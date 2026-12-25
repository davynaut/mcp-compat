import { constants } from 'node:fs';
import { cp, lstat, mkdir, open, readdir, realpath, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { checkFiles, openBundle, Problem } from './bundle.js';
import { identify } from './binary.js';

const octal = mode => (mode & 0o7777).toString(8).padStart(4, '0');
const ensure = (value, message) => { if (!value) throw new Problem(message); };

async function hash(handle) {
  const h = createHash('sha256');
  for await (const chunk of handle.createReadStream({ start: 0, autoClose: false })) h.update(chunk);
  return h.digest('hex');
}

// Never chmod a path taken directly from a manifest. Check the inode we opened,
// apply a single owner permission and verify the contents on the same handle.
async function setOwnerExecute(root, path, expected) {
  const base = await realpath(root), target = join(base, path);
  ensure(await realpath(target) === target, 'Refusing an indirect launcher path.');
  const before = await lstat(target);
  ensure(before.isFile(), 'Expected a regular launcher.');
  const handle = await open(target, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await handle.stat();
    ensure(info.isFile() && info.nlink === 1 && info.dev === before.dev && info.ino === before.ino &&
      info.uid === process.getuid() && (info.mode & 0o7122) === 0 && (info.mode & 0o400) &&
      octal(info.mode) === expected, 'Refusing a linked, unowned, changed or unsafe launcher.');
    const header = Buffer.alloc(65536);
    const { bytesRead } = await handle.read(header, 0, header.length, 0);
    const binary = identify(header.subarray(0, bytesRead));
    ensure(binary?.os === process.platform && binary.arch.includes(process.arch),
      'Only a recognized native launcher for this OS and CPU can be repaired.');
    const sha256 = await hash(handle);
    const original = info.mode & 0o777;
    await handle.chmod(original | 0o100);
    try {
      const after = await lstat(target);
      ensure(after.dev === info.dev && after.ino === info.ino && after.nlink === 1 &&
        (after.mode & 0o7777) === (original | 0o100) && await hash(handle) === sha256,
        'Launcher verification failed.');
      return { path, before: octal(original), after: octal(after.mode), sha256 };
    } catch (err) {
      await handle.chmod(original);
      throw err;
    }
  } finally { await handle.close(); }
}

export async function fixLauncher(bundle, files, binaries, input) {
  ensure(['linux', 'darwin'].includes(process.platform), 'Use --fix on the matching macOS or Linux host.');
  const match = binaries.find(b => b.binary?.platform === process.platform && b.status === 'pass')?.binary;
  const candidate = [...files.permissions.values()].find(p => p.path === match?.path);
  const missing = files.errors.filter(e => files.permissions.get(e)?.path === match?.path && files.permissions.has(e));
  ensure(bundle.manifest.server.type === 'binary' && match && match.arch.includes(process.arch) &&
    binaries.every(b => b.status !== 'fail') && missing.length === files.errors.length,
    'Repair requires a compatible native launcher and no unrelated file errors.');
  if (!candidate) {
    ensure(!bundle.archive, 'Launcher needs no permission change. No copy was created.');
    return;
  }
  const bits = parseInt(candidate.actual, 8);
  ensure((bits & 0o7122) === 0 && (bits & 0o400), 'Refusing unsafe launcher permissions.');
  // A signed .mcpb must remain byte-for-byte unchanged. Export a private
  // unpacked directory only when the destination does not already exist.
  let created = false;
  const root = bundle.archive ? resolve(input + '.fixed') : bundle.root;
  try {
    if (bundle.archive) {
      await mkdir(root, { mode: 0o700 });
      created = true;
      for (const name of await readdir(bundle.root)) {
        await cp(join(bundle.root, name), join(root, name), { recursive: true, force: false, errorOnExist: true });
      }
      // Extraction uses owner-only access. Restore the original safe launcher mode first.
      const h = await open(join(root, candidate.path), constants.O_RDONLY | constants.O_NOFOLLOW);
      try { await h.chmod(bits); } finally { await h.close(); }
    }
    const change = await setOwnerExecute(root, candidate.path, candidate.actual);
    const verified = await openBundle(root);
    const result = checkFiles(verified);
    ensure(!result.errors.length && octal(verified.entries.get(candidate.path)) === change.after,
      'Permission recheck failed. Inspect the installation before starting it.');
    return { bundle: verified, change: { ...change, copy: created } };
  } catch (err) {
    if (created) await rm(root, { recursive: true, force: true });
    if (err instanceof Problem) throw err;
    const code = /^[A-Z_]{1,40}$/.test(err.code ?? '') ? ' (' + err.code + ')' : '';
    throw new Problem(err.code === 'EEXIST' ? 'The .fixed directory already exists. Check it directly or choose a new input path.' :
      'Repair failed' + code + '. Check permissions and available disk space.');
  }
}
