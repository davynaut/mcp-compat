// Disposable runners only. Call the embedded best-practices tool without Azure credentials.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const releases = {
  'darwin-arm64': [
    ['2.0.5', 'b49909a925f7e4fade530098e68f5d81bf2522f083ea9b5c5534f4be60a0c348'],
  ],
  'linux-x64': [
    ['3.0.3', '06728273d7783660e1421c08fa0391205df92b515a225bf5733997cfb7778ca7'],
    ['4.0.0-beta.14', 'f7d1856a71cbdd815675a7cd702852a8862347482691b79b7f52c139d4e2f747'],
  ],
};
const host = process.platform + '-' + process.arch;
assert.ok(releases[host], 'Use a disposable macOS ARM64 or Linux x64 runner.');
const root = fileURLToPath(new URL('../../', import.meta.url));
const cli = join(root, 'dist/cli.cjs');
// These servers omit the full read-only hints at discovery. The reviewed
// case reads the embedded azure-general-codegen-best-practices.txt resource.
const suite = join(root, 'examples/azure.tests.json');
const unpack = join(root, 'node_modules/@anthropic-ai/mcpb/dist/cli/cli.js');
const reports = join(root, 'reports', 'repair');
await mkdir(reports, { recursive: true });
const mode = async path => ((await stat(path)).mode & 0o7777).toString(8).padStart(4, '0');
async function hash(path) {
  const h = createHash('sha256');
  for await (const chunk of createReadStream(path)) h.update(chunk);
  return h.digest('hex');
}

async function verify(version, digest, cwd) {
  const opts = { cwd, timeout: 100000, encoding: 'utf8',
    env: { HOME: cwd, TMPDIR: cwd, PATH: process.env.PATH, LANG: 'en_US.UTF-8' } };
  const name = 'Azure.Mcp.Server-' + host.replace('darwin', 'osx') + '.mcpb';
  const url = 'https://github.com/microsoft/mcp/releases/download/Azure.Mcp.Server-' + version + '/' + name;
  const archive = join(cwd, name);
  execFileSync('curl', ['--proto', '=https', '--proto-redir', '=https', '-fsSL', '--retry', '2',
    '--max-time', '90', url, '-o', archive], opts);
  assert.equal(await hash(archive), digest, 'Unexpected release digest');
  function check(input, stage, expected, ...flags) {
    const result = spawnSync(process.execPath, [cli, 'check', input, '--json', '--timeout', '45000',
      '--report', join(reports, version + '-' + stage + '.html'), ...flags], opts);
    assert.equal(result.status, expected, result.stdout || result.stderr || result.error?.message);
    return JSON.parse(result.stdout);
  }
  const detected = check(archive, 'archive', 1);
  assert.ok(detected.checks.some(c => c.status === 'fail' && c.message.includes('owner execute')));
  const extension = join(cwd, 'Claude Extensions', 'test');
  await mkdir(join(cwd, 'Claude Extensions'));
  execFileSync(process.execPath, [unpack, 'unpack', archive, extension], opts);
  const launcher = join(extension, 'server', 'azmcp');
  const manifest = JSON.parse(await readFile(join(extension, 'manifest.json'), 'utf8'));
  assert.equal(manifest.server.mcp_config.command, '${__dirname}/server/azmcp');
  assert.deepEqual(manifest.server.mcp_config.args, ['server', 'start']);
  const binary = await hash(launcher);
  assert.equal(await mode(launcher), '0644');
  const denied = spawnSync(launcher, ['server', 'start'], { ...opts, cwd: extension, timeout: 5000 });
  assert.equal(denied.error?.code, 'EACCES');
  console.log(host, version, 'confirmed EACCES before repair');
  const fixed = check(extension, 'installed', 0, '--fix', '--run', '--tool-tests', suite);
  assert.equal(fixed.toolTests.called, 1);
  assert.equal(fixed.toolTests.passed, 1);
  assert.equal(fixed.toolTests.cases[0].tool, 'get_azure_bestpractices');
  assert.equal(fixed.repair.before, '0644');
  assert.equal(fixed.repair.after, '0744');
  assert.equal(fixed.repair.sha256, binary);
  assert.equal(await mode(launcher), '0744');
  assert.equal(await hash(launcher), binary);
  assert.ok(fixed.tools?.length > 0);
  assert.equal(check(extension, 'repeat', 0, '--fix').repair, undefined);
  const copy = check(archive, 'copy', 0, '--fix', '--run');
  assert.deepEqual(copy.tools, fixed.tools);
  assert.equal(await hash(archive), digest);
  assert.equal(await hash(join(archive + '.fixed', 'server', 'azmcp')), binary);
  const summary = { host, version, url, archiveSha256: digest, launcherSha256: binary,
    originalError: denied.error.code, before: fixed.repair.before, after: fixed.repair.after,
    protocol: fixed.protocol, toolsDiscovered: fixed.tools.length, calls: fixed.toolTests.called,
    result: fixed.toolTests.cases[0], originalArchiveUnchanged: true,
    extractedCopyVerified: true, repeatIsNoOp: true };
  console.log(summary);
  await writeFile(join(reports, version + '.json'), JSON.stringify(summary, null, 2) + '\n');
}

for (const [version, digest] of releases[host]) {
  const dir = await mkdtemp(join(tmpdir(), 'azure-repair-'));
  try { await verify(version, digest, dir); }
  finally { await rm(dir, { recursive: true, force: true }); }
}
