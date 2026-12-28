import { createWriteStream } from 'node:fs';
import { lstat, mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, posix, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { crc32 } from 'node:zlib';
import { openPromise } from 'yauzl';
import { VERSIONED_MANIFEST_SCHEMAS } from '@anthropic-ai/mcpb/schemas';

const maxBytes = 512 * 1024 * 1024;
const maxManifest = 1024 * 1024;
const targets = ['linux', 'darwin', 'win32'];

export class Problem extends Error {}
const requireThat = (ok, message) => { if (!ok) throw new Problem(message); };

function portablePath(name) {
  return name.length <= 4096 && name.split('/').every(part =>
    part && part !== '.' && part !== '..' && !/[\x00-\x1f\\:<>"|?*]/.test(part) &&
    !/[. ]$/.test(part) && !/^(?:aux|con|prn|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part));
}

async function readArchive(file, root, add) {
  const zip = await openPromise(file, { autoClose: false, strictFileNames: true });
  try {
    for await (const item of zip.eachEntry()) {
      const dir = item.fileName.endsWith('/');
      const name = dir ? item.fileName.slice(0, -1) : item.fileName;
      const mode = item.externalFileAttributes >>> 16;
      const type = mode & 0o170000;
      requireThat(!type || type === (dir ? 0o040000 : 0o100000), 'Remove links and special files from the ZIP.');
      requireThat(!item.isEncrypted() && [0, 8].includes(item.compressionMethod), 'Use unencrypted ZIP entries with store or deflate.');
      add(name, item.uncompressedSize, mode, dir);
      if (dir) continue;
      const path = resolve(root, name);
      requireThat(path.startsWith(root + sep), 'Archive path exceeds bundle root.');
      await mkdir(dirname(path), { recursive: true });
      const stream = await zip.openReadStreamPromise(item);
      let crc = 0;
      await pipeline(stream, async function* verify(input) {
        for await (const chunk of input) {
          crc = crc32(chunk, crc);
          yield chunk;
        }
      }, createWriteStream(path, { flags: 'wx', mode: 0o600 | (mode & 0o100) }));
      requireThat(crc === item.crc32, 'Damaged ZIP entry. Rebuild the bundle.');
    }
  } finally {
    zip.close();
  }
}

async function indexDirectory(root, add, prefix = '') {
  for (const item of await readdir(join(root, prefix), { withFileTypes: true })) {
    const name = prefix + item.name;
    requireThat(item.isDirectory() || item.isFile(), 'Remove symlinks and special files from the bundle.');
    const stat = await lstat(join(root, name));
    add(name, stat.size, stat.mode, item.isDirectory());
    if (item.isDirectory()) await indexDirectory(root, add, name + '/');
  }
}

export async function openBundle(input) {
  const entries = new Map();
  const folded = new Set();
  let size = 0;
  function add(name, bytes, mode, dir) {
    requireThat(portablePath(name), 'Invalid or nonportable path in bundle. Check for reserved Windows names or characters, separators and relative segments.');
    requireThat(!folded.has(name.toLowerCase()), 'Duplicate or case-colliding paths in bundle.');
    folded.add(name.toLowerCase());
    size += bytes;
    requireThat(folded.size <= 30000 && size <= maxBytes, 'Bundle exceeds 30,000 entries or 512 MiB expanded.');
    if (name === 'manifest.json') requireThat(bytes <= maxManifest, 'Manifest exceeds 1 MiB.');
    if (!dir) entries.set(name, mode);
  }
  let temporary;
  const dispose = async () => {
    if (temporary) await rm(temporary, { recursive: true, force: true, maxRetries: 3 });
  };
  try {
    const file = resolve(input);
    const info = await lstat(file);
    let root = file;
    if (info.isFile()) {
      requireThat(info.size <= maxBytes, 'Archive exceeds 512 MiB.');
      root = temporary = await mkdtemp(join(tmpdir(), 'mcp-compat-'));
      await readArchive(file, root, add);
    } else {
      requireThat(info.isDirectory(), 'Use a regular file or directory.');
      await indexDirectory(root, add);
    }
    requireThat(entries.has('manifest.json'), 'Expected manifest.json at the bundle root.');
    let raw;
    try { raw = JSON.parse(await readFile(join(root, 'manifest.json'), 'utf8')); }
    catch { throw new Problem('manifest.json is not valid JSON.'); }
    const version = raw?.manifest_version ?? raw?.dxt_version;
    requireThat(typeof version === 'string' && Object.hasOwn(VERSIONED_MANIFEST_SCHEMAS, version),
      'Set manifest_version to 0.1, 0.2, 0.3 or 0.4.');
    const parsed = VERSIONED_MANIFEST_SCHEMAS[version].safeParse(raw);
    if (!parsed.success) {
      const fields = parsed.error.issues.slice(0, 4).map(issue =>
        (issue.path.join('.') || 'manifest') + ' (' + issue.code + ')');
      throw new Problem('Invalid manifest fields: ' + fields.join(', '));
    }
    return { root, entries, manifest: parsed.data, version, archive: Boolean(temporary), dispose };
  } catch (error) {
    await dispose();
    if (error instanceof Problem) throw error;
    throw new Problem(error.code === 'ENOENT' ? 'Bundle path does not exist.' :
      'Cannot read bundle. Check access, ZIP structure and entry paths.');
  }
}

export function launchConfig(server, platform) {
  const base = server.mcp_config;
  const override = base.platform_overrides?.[platform] ?? {};
  return { command: override.command ?? base.command, args: override.args ?? base.args ?? [],
    env: override.env ?? base.env ?? {} };
}

// Static checks use the bundle index's forward slashes, regardless of the host OS.
export function launchPaths(server, platform) {
  const { command, args } = launchConfig(server, platform);
  const expand = value => value.replaceAll('${/}', '/').replaceAll('${pathSeparator}', '/');
  return { command: expand(command), args: args.map(expand) };
}

export function checkFiles(bundle) {
  const { manifest, entries } = bundle;
  const { server } = manifest;
  const platforms = manifest.compatibility?.platforms ?? targets;
  const warnings = [];
  const errors = [];
  const permissions = new Map();
  function inspect(path, label, executable) {
    path = path.replace(/^\$\{__dirname\}[\\/]/, '').replaceAll('\\', '/').replace(/\/{2,}/g, '/').replace(/(^|\/)(?:\.\/)+/g, '$1');
    if (!portablePath(path) || !entries.has(path)) {
      errors.push(`${label}: missing file "${path}". Check spelling, case and pack exclusions.`);
    } else if (executable && (bundle.archive || process.platform !== 'win32') && !(entries.get(path) & 0o100)) {
      const issue = `${label}: "${path}" lacks the Unix owner execute bit. Pack with executable permissions.`;
      errors.push(issue);
      const bits = entries.get(path) & 0o7777;
      const octal = mode => mode.toString(8).padStart(4, '0');
      if (entries.get(path)) permissions.set(issue, { path, actual: octal(bits), suggested: octal(bits | 0o100) });
    }
  }
  inspect(server.entry_point, 'server.entry_point', false);
  for (const key of Object.keys(server.mcp_config.platform_overrides ?? {})) {
    if (!targets.includes(key)) warnings.push(`Unknown platform override "${key}". Use win32, darwin or linux.`);
  }
  for (const platform of platforms) {
    const { command, args } = launchPaths(server, platform);
    if (!command.trim()) errors.push(`${platform}: empty launch command.`);
    const local = /^\$\{__dirname\}[\\/]/;
    if (local.test(command) || /^\.?[\\/]/.test(command) || /^[A-Za-z]:/.test(command) ||
        command.includes('/') || command.includes('\\') || entries.has(command)) {
      inspect(command, platform + ' command', platform !== 'win32');
    }
    const script = args[0];
    if ((command === 'node' || command === 'node.exe') && script && !script.includes('${') &&
        !/^(?:-|[\\/]|[A-Za-z]:)/.test(script) && /\.[cm]?js$/i.test(script)) {
      // Normalize against the bundle index. Leading .. segments remain visible to portablePath.
      inspect(posix.normalize(script.replaceAll('\\', '/')), platform + ' script', false);
    }
    for (const arg of args) {
      const path = arg.replace(local, '').replaceAll('\\', '/');
      if (local.test(arg) && !path.includes('${') && !path.endsWith('/') &&
          !entries.has(path) && !Array.from(entries.keys()).some(key => key.startsWith(path + '/'))) {
        inspect(arg, platform + ' argument', false);
      }
    }
  }
  if (!bundle.archive && process.platform === 'win32' && platforms.some(os => os !== 'win32')) {
    warnings.push('Check the packed archive to verify Unix permissions on Windows.');
  }
  return { errors: [...new Set(errors)], warnings, platforms, permissions };
}
