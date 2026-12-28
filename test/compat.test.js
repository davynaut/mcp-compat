import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, readFileSync, writeFileSync, existsSync, createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import yazl from 'yazl';
import { chmodSync, linkSync, statSync, unlinkSync } from 'node:fs';

const root = mkdtempSync(join(tmpdir(), 'mcp compat tests '));
after(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
const example = JSON.parse(readFileSync('examples/hello/manifest.json'));
const hello = readFileSync('examples/hello/server.cjs', 'utf8');
let index = 0;

async function zip(files, comment = '') {
  const path = join(root, `sample ${++index}.mcpb`);
  const zip = new yazl.ZipFile();
  const done = pipeline(zip.outputStream, createWriteStream(path));
  for (const [name, value, mode = 0o100644] of files) zip.addBuffer(Buffer.from(value), name, { mode });
  zip.end({ comment });
  await done;
  return path;
}

async function fixture({ manifest = example, server = hello } = {}) {
  return zip([['manifest.json', JSON.stringify(manifest)], ['server.cjs', server]]);
}

function execute(args, env = {}) {
  const proc = spawnSync(process.execPath, args, {
    encoding: 'utf8', timeout: 15000, env: { ...process.env, ...env }, windowsHide: true,
  });
  assert.ifError(proc.error);
  assert.equal(proc.stderr, '', proc.stderr);
  return proc;
}
function check(path, flags = [], expected = 0) {
  const proc = execute(['dist/cli.cjs', 'check', path, ...flags, '--json']);
  assert.equal(proc.status, expected, proc.stdout);
  const data = JSON.parse(proc.stdout);
  assert.equal(data.ok, expected === 0);
  return data;
}
function error(path, flags = []) {
  const report = check(path, flags, 1);
  return report.checks.find(c => c.status === 'fail').message;
}

test('defaults to static and never executes server code', async () => {
  const sentinel = join(root, 'executed');
  const path = await fixture({ server: `require('fs').writeFileSync(${JSON.stringify(sentinel)}, 'ran')` });
  assert.equal(check(path).mode, 'static');
  assert.equal(existsSync(sentinel), false);
});

test('packed bundle runs through modern discovery and reports tools', async () => {
  const report = check(await fixture(), ['--run', '--require-tool', 'hello']);
  assert.equal(report.protocol, '2026-07-28');
  assert.deepEqual(report.tools, ['hello']);
});

test('unpacked bundle supports explicit legacy initialization and notification', () => {
  assert.equal(check('examples/hello', ['--run', '--protocol', 'legacy']).protocol, '2025-11-25');
});

test('auto falls back when discovery is rejected, modern-only mode fails', async () => {
  const server = hello.replace("method === 'server/discover'", 'false');
  const file = await fixture({ server });
  assert.equal(check(file, ['--run']).protocol, '2025-11-25');
  assert.match(error(file, ['--run', '--protocol', 'modern']), /-32601/);
});

test('walks tool pages and catches repeated cursors', async () => {
  const server = hello.replace('return result({ tools: [tool] });',
    "return result(params.cursor ? { tools: [tool] } : { tools: [], nextCursor: 'second' });");
  const file = await fixture({ server });
  assert.deepEqual(check(file, ['--run']).tools, ['hello']);
  const repeated = await fixture({ server: server.replace('params.cursor ?', 'false ?') });
  assert.match(error(repeated, ['--run']), /cursor/);
});

test('a resources-only server can pass without a tools capability', async () => {
  const file = await fixture({ server: hello.replace('tools: {}', 'resources: {}'), manifest: { ...example, tools: [] } });
  assert.equal(check(file, ['--run']).tools, null);
  assert.match(error(file, ['--run', '--require-tool', 'hello']), /Missing required/);
});

test('missing declared tools and invalid schemas fail', async () => {
  const file = await fixture({ server: hello.replace('tools: [tool]', 'tools: []') });
  assert.match(error(file, ['--run']), /Missing required tool: hello/);
  const bad = await fixture({ server: hello.replace("type: 'object'", "type: 'integer'") });
  assert.match(error(bad, ['--run']), /inputSchema/);
});

test('reports every missing manifest and CLI tool once before any tool calls', async () => {
  const marker = join(root, 'called with missing required tools');
  const file = await fixture({
    manifest: { ...example, tools: [...example.tools, { name: 'search', description: 'Search records' }] },
    server: hello.replace("  if (id == null) return;", `  if (method === 'tools/call') require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'called');\n  if (id == null) return;`),
  });
  assert.equal(error(file, [
    '--run', '--tool-tests', 'examples/hello.tests.json',
    '--require-tool', 'export', '--require-tool', 'search', '--require-tool', 'export',
  ]), 'Missing required tools: search, export');
  assert.equal(existsSync(marker), false);
});

test('rejects invalid or missing manifests, malformed ZIPs and case conflicts', async () => {
  assert.match(error(await zip([['manifest.json', '{}']])), /manifest_version/);
  assert.match(error(await zip([['nested/manifest.json', '{}']])), /bundle root/);
  assert.match(error(await fixture({ manifest: { ...example, server: null } })), /server/);
  assert.match(error(await zip([['A.txt', 'a'], ['a.txt', 'b']])), /case-colliding/);
  const invalid = join(root, 'invalid.mcpb');
  writeFileSync(invalid, 'not an archive');
  assert.match(error(invalid), /ZIP/);
});

test('rejects Windows-reserved characters in archive paths on every host', async () => {
  const pack = name => zip([['manifest.json', JSON.stringify(example)], ['server.cjs', hello], [name, 'data']]);
  for (const char of '<>"|?*') {
    assert.match(error(await pack(`assets/file${char}1.txt`)), /nonportable path/);
  }
  assert.match(error(await pack('assets?/file.txt')), /nonportable path/);
  check(await pack('assets/file (1) + [2].txt'));
});

test('rejects symlink entries and unsafe paths without writing outside extraction', async () => {
  const file = await zip([['link', 'target', 0o120777]]);
  assert.match(error(file), /links/);
  const traversal = await zip([['aa/file.txt', 'example']]);
  const buf = readFileSync(traversal);
  for (let i = buf.indexOf('aa/file.txt'); i >= 0; i = buf.indexOf('aa/file.txt')) buf.write('..', i);
  writeFileSync(traversal, buf);
  assert.match(error(traversal), /ZIP|path/);
});

test('catches a missing entry and a missing file in another OS override', async () => {
  const manifest = structuredClone(example);
  manifest.server.entry_point = 'Server.cjs';
  assert.match(error(await fixture({ manifest })), /Server.cjs/);
  manifest.server.entry_point = 'server.cjs';
  manifest.server.mcp_config.platform_overrides = { darwin: { args: ['${__dirname}/mac.cjs'] } };
  assert.match(error(await fixture({ manifest })), /darwin argument/);
});

test('a Windows-packed direct Unix launcher needs executable metadata', async () => {
  const manifest = structuredClone(example);
  manifest.server = { type: 'binary', entry_point: 'bin/server', mcp_config: {
    command: '${__dirname}/bin/server', platform_overrides: { win32: { command: '${__dirname}/bin/server.exe' } }
  } };
  const pack = mode => zip([['manifest.json', JSON.stringify(manifest)], ['bin/server', 'demo', mode], ['bin/server.exe', 'demo']]);
  assert.match(error(await pack(0o100644)), /execute bit/);
  assert.equal(check(await pack(0o100755)).ok, true);
});

test('a CPU mismatch on another OS fails static checks but allows a host probe', async () => {
  const other = process.platform === 'linux' ? 'darwin' : 'linux';
  const { binary } = nativeFixture(other, process.arch === 'arm64' ? 'x64' : 'arm64');
  const manifest = structuredClone(example);
  manifest.compatibility = { platforms: [process.platform, other] };
  manifest.server.mcp_config.platform_overrides = { [other]: { command: '${__dirname}/launcher' } };
  const path = await zip([['manifest.json', JSON.stringify(manifest)], ['server.cjs', hello],
    ['launcher', binary, 0o100755]]);
  const flags = ['--arch', process.arch];
  assert.match(error(path, flags), /Expected native/);
  const report = check(path, [...flags, '--run']);
  assert.ok(report.checks.some(c => c.stage === 'binary' && c.status === 'warn' && /Expected native/.test(c.message)));
  assert.deepEqual(report.tools, ['hello']);
});

test('unsupported OS and missing commands have clear diagnostics', async () => {
  const manifest = structuredClone(example);
  manifest.compatibility = { platforms: [process.platform === 'win32' ? 'linux' : 'win32'] };
  assert.match(error(await fixture({ manifest }), ['--run']), /operating system/);
  delete manifest.compatibility;
  manifest.server.mcp_config.command = 'mcp-compat-nonexistent-executable';
  assert.match(error(await fixture({ manifest }), ['--run']), /command not found/);
});

function nativeFixture(os, cpu = 'x64') {
  const binary = Buffer.alloc(64);
  if (os === 'linux') {
    binary.writeUInt32BE(0x7f454c46);
    binary[4] = 2;
    binary[5] = 1;
    binary.writeUInt16LE(cpu === 'arm64' ? 183 : 62, 18);
  } else {
    binary.writeUInt32LE(0xfeedfacf);
    binary.writeUInt32LE(cpu === 'arm64' ? 0x100000c : 0x1000007, 4);
  }
  const manifest = { ...example, compatibility: { platforms: [os] },
    server: { type: 'binary', entry_point: 'launcher', mcp_config: { command: '${__dirname}/launcher' } } };
  return { binary, manifest };
}

test('--arch riscv64 distinguishes 32-bit and 64-bit RISC-V ELF launchers', async () => {
  const { manifest, binary } = nativeFixture('linux');
  binary.writeUInt16LE(243, 18); // EM_RISCV
  const pack = elfClass => {
    binary[4] = elfClass;
    return zip([['manifest.json', JSON.stringify(manifest)], ['launcher', binary, 0o100755]]);
  };
  const flags = ['--arch', 'riscv64'];
  assert.match(error(await pack(1), flags), /ELF riscv32.*Expected native riscv64/);
  const good = check(await pack(2), flags);
  assert.ok(good.checks.some(c => c.status === 'pass' && /ELF riscv64/.test(c.message)));
  const invalid = check(await pack(0), flags);
  assert.ok(invalid.checks.some(c => c.status === 'warn' && /ELF unknown/.test(c.message)));

  binary[5] = 2; // ELFDATA2MSB
  binary.writeUInt16BE(243, 18);
  assert.match(error(await pack(1), flags), /ELF riscv32.*Expected native riscv64/);
  assert.ok(check(await pack(2), flags).checks.some(c => c.status === 'pass' && /ELF riscv64/.test(c.message)));
});

test('ELF32 RV64ILP32 launchers target RV64 in either byte order', async () => {
  const { manifest, binary } = nativeFixture('linux');
  binary[4] = 1; // ELFCLASS32
  const pack = bytes => zip([['manifest.json', JSON.stringify(manifest)], ['launcher', bytes, 0o100755]]);
  const flags = ['--arch', 'riscv64'];
  for (const order of [1, 2]) {
    binary[5] = order;
    const endian = order === 1 ? 'LE' : 'BE';
    binary[`writeUInt16${endian}`](243, 18);
    binary[`writeUInt32${endian}`](0x25, 36); // RV64ILP32 with RVC and double-float flags
    const report = check(await pack(binary), flags);
    assert.ok(report.checks.some(c => c.status === 'pass' && /ELF riscv64/.test(c.message)));
    binary[`writeUInt32${endian}`](0x05, 36);
    assert.match(error(await pack(binary), flags), /ELF riscv32/);
  }
  const truncated = check(await pack(binary.subarray(0, 39)), flags);
  assert.ok(truncated.checks.some(c => c.status === 'warn' && /ELF unknown/.test(c.message)));
});

test('separator placeholders resolve to the bundled launcher for file and CPU checks', async () => {
  const { manifest, binary } = nativeFixture('linux');
  manifest.server.entry_point = 'bin/launcher';
  manifest.server.mcp_config.command = '${__dirname}${/}bin${pathSeparator}launcher';
  const pack = mode => zip([['manifest.json', JSON.stringify(manifest)], ['bin/launcher', binary, mode]]);
  const file = await pack(0o100755);
  check(file, ['--arch', 'x64']);
  assert.match(error(file, ['--arch', 'arm64']), /Expected native arm64/);
  assert.match(error(await pack(0o100644)), /execute bit/);
});

test('separator placeholders in bundled arguments still require the file to exist', async () => {
  const manifest = structuredClone(example);
  manifest.server.mcp_config.args = ['${__dirname}${pathSeparator}server.cjs'];
  check(await fixture({ manifest }), ['--run']);
  manifest.server.mcp_config.args = ['${__dirname}${pathSeparator}missing${/}server.cjs'];
  assert.match(error(await fixture({ manifest })), /missing file "missing\/server.cjs"/);
});

test('checks relative Node script arguments in directories and archives', async () => {
  const manifest = structuredClone(example);
  const folder = mkdtempSync(join(root, 'relative-node-'));
  writeFileSync(join(folder, 'server.cjs'), hello);
  mkdirSync(join(folder, 'lib'));
  writeFileSync(join(folder, 'lib', 'server.cjs'), hello);
  async function bundles() {
    writeFileSync(join(folder, 'manifest.json'), JSON.stringify(manifest));
    return [folder, await zip([
      ['manifest.json', JSON.stringify(manifest)],
      ['server.cjs', hello],
      ['lib/server.cjs', hello],
    ])];
  }
  const config = manifest.server.mcp_config;
  config.args = ['./missing.cjs'];
  for (const input of await bundles()) assert.match(error(input), /missing file "missing.cjs"/);
  config.args = ['././server.cjs'];
  for (const input of await bundles()) check(input);
  config.args = ['lib/../server.cjs'];
  for (const input of await bundles()) {
    check(input);
    check(input, ['--run', '--protocol', 'modern', '--require-tool', 'hello']);
  }
  config.args = ['lib/../missing.cjs'];
  for (const input of await bundles()) assert.match(error(input), /missing file "missing\.cjs"/);
  config.args = ['lib/../../server.cjs'];
  for (const input of await bundles()) assert.match(error(input), /missing file "\.\.\/server\.cjs"/);
  config.args = ['./server.cjs', './missing.cjs'];
  config.platform_overrides = { win32: { command: 'node.exe', args: ['.\\Server.cjs'] } };
  for (const input of await bundles()) assert.match(error(input), /win32 script: missing file "Server.cjs"/);
  config.platform_overrides.win32.args = ['lib\\..\\server.cjs'];
  for (const input of await bundles()) check(input);
  config.platform_overrides.win32.args = ['-e', 'process.exit(0)', './missing.cjs'];
  for (const input of await bundles()) check(input);
  config.args = ['./${user_config.script}.cjs'];
  for (const input of await bundles()) check(input);
  config.args = ['lib/missing.js'];
  for (const input of await bundles()) assert.match(error(input), /missing file "lib\/missing.js"/);
  for (const script of ['lib/./server.cjs', 'lib//server.cjs']) {
    config.args = [script];
    for (const input of await bundles()) check(input);
  }
});

test('publisher repair changes just the mode byte, refuses signatures and never overwrites', async () => {
  for (const os of ['linux', 'darwin']) {
    const { manifest, binary } = nativeFixture(os, 'arm64');
    const entries = [['manifest.json', JSON.stringify(manifest)], ['launcher', binary], ['note.txt', 'untouched']];
    const input = await zip(entries);
    const source = readFileSync(input);
    const output = input + '.new.mcpb';
    const patched = check(input, ['--fix-archive', output]);
    assert.equal(patched.repair.before, '0644');
    assert.equal(patched.repair.after, '0744');
    assert.equal(patched.mode, 'static');
    check(output, ['--arch', 'arm64']);
    const changed = readFileSync(output);
    assert.equal(changed.length, source.length);
    assert.deepEqual([...source].flatMap((v, i) => changed[i] === v ? [] : [v ^ changed[i]]), [0o100]);
    check(input, ['--fix-archive', output], 1);
    check(input, ['--fix-archive', input], 1);
    check(input, ['--fix-archive', output, '--run'], 2);
    check(input, ['--fix-archive', output, '--arch', 'x64'], 1);
    assert.deepEqual(readFileSync(input), source);
    assert.deepEqual(readFileSync(output), changed);
    const signed = await zip(entries, 'MCPB_SIG_V1');
    assert.match(error(signed, ['--fix-archive', signed + '.new.mcpb']), /Signed or commented/);
    assert.equal(existsSync(signed + '.new.mcpb'), false);
  }
});

test('repair refuses scripts, foreign binaries and incompatible platforms without producing output', async () => {
  const os = process.platform === 'darwin' ? 'linux' : 'darwin';
  const { manifest, binary } = nativeFixture(os);
  for (const content of [binary, 'echo hello']) {
    const file = await zip([['manifest.json', JSON.stringify(manifest)], ['launcher', content]]);
    const original = readFileSync(file);
    check(file, ['--fix'], 1);
    assert.deepEqual(readFileSync(file), original);
    assert.equal(existsSync(file + '.fixed'), false);
  }
});

test('repair is opt-in, content preserving, idempotent and refuses hard links or writable launchers',
  { skip: process.platform === 'win32' }, async () => {
    const { manifest, binary } = nativeFixture(process.platform, process.arch);
    const file = await zip([['manifest.json', JSON.stringify(manifest)], ['launcher', binary], ['other', 'restricted']]);
    const original = readFileSync(file);
    check(file, [], 1);
    assert.equal(existsSync(file + '.fixed'), false);
    const result = check(file, ['--fix']);
    assert.equal(result.repair.after, '0744');
    assert.equal(result.repair.before, '0644');
    assert.deepEqual(readFileSync(file), original);
    const folder = file + '.fixed';
    const path = join(folder, 'launcher');
    assert.deepEqual(readFileSync(path), binary);
    assert.equal(statSync(path).mode & 0o777, 0o744);
    assert.equal(statSync(join(folder, 'other')).mode & 0o111, 0);
    assert.equal(check(folder, ['--fix']).repair, undefined);
    assert.match(error(file, ['--fix']), /already exists/);
    chmodSync(path, 0o666);
    check(folder, ['--fix'], 1);
    assert.equal(statSync(path).mode & 0o777, 0o666);
    chmodSync(path, 0o640);
    const alias = join(root, 'alias');
    linkSync(path, alias);
    check(folder, ['--fix'], 1);
    assert.equal(statSync(path).mode & 0o777, 0o640);
    unlinkSync(alias);
    assert.equal(check(folder, ['--fix']).repair.after, '0740');
  });

test('timeout, premature exit, and stdout noise fail without leaking logs', async () => {
  assert.match(error(await fixture({ server: 'setInterval(()=>{},5000)' }), ['--run','--timeout','400']), /Timed out/);
  assert.match(error(await fixture({ server: 'process.exit(3)' }), ['--run']), /exit|closed/i);
  const noisy = await fixture({ server: "console.log('log leak'); console.error('extra log leak')" });
  const msg = error(noisy, ['--run']);
  assert.match(msg, /stdout/);
  assert.doesNotMatch(msg, /leak/);
});

test('user_config is explicit, respects platform overrides, and does not leak into reports', async () => {
  const manifest = structuredClone(example);
  manifest.user_config = { test: { type: 'string', title: 'Test', description: 'Example', required: true } };
  manifest.server.mcp_config.platform_overrides = { [process.platform]: { env: { DEMO: '${user_config.test}' } } };
  const file = await fixture({ manifest, server: "if (process.env.DEMO !== 'private example') process.exit(2);\n" + hello });
  assert.match(error(file, ['--run']), /user_config.test/);
  const config = join(root, 'config.json');
  writeFileSync(config, JSON.stringify({ test: 'private example' }));
  const report = check(file, ['--run', '--config', config]);
  assert.doesNotMatch(JSON.stringify(report), /private example/);
});

test('numeric user_config checks inclusive bounds before launch without exposing values', async () => {
  const manifest = structuredClone(example);
  manifest.user_config = { retries: { type: 'number', title: 'Retries', description: 'Example', required: true, min: 0, max: 5 } };
  manifest.server.mcp_config.args.push('${user_config.retries}');
  const started = join(root, 'retries.txt');
  const server = `require('node:fs').writeFileSync(${JSON.stringify(started)}, process.argv[2]);\n` + hello;
  const file = await fixture({ manifest, server });
  const config = join(root, 'retries.json');
  const flags = ['--run', '--config', config];
  for (const [retries, rule] of [[6, 'at most 5'], [-1, 'at least 0'], ['many', 'a number'], ['3', 'a number']]) {
    writeFileSync(config, JSON.stringify({ retries }));
    assert.equal(error(file, flags), `user_config.retries must be ${rule}.`);
    assert.equal(existsSync(started), false);
  }
  for (const retries of [0, 5]) {
    writeFileSync(config, JSON.stringify({ retries }));
    check(file, flags);
    assert.equal(readFileSync(started, 'utf8'), String(retries));
  }
});

test('required user_config lists reject missing entries before launching the server', async () => {
  const manifest = structuredClone(example);
  manifest.user_config = { folders: { type: 'directory', title: 'Folders', description: 'Example', required: true, multiple: true } };
  manifest.server.mcp_config.args.push('${user_config.folders}');
  const received = join(root, 'received.json');
  const server = `require('node:fs').writeFileSync(${JSON.stringify(received)}, JSON.stringify(process.argv.slice(2)));\n` + hello;
  const file = await fixture({ manifest, server });
  const config = join(root, 'folders.json');
  const flags = ['--run', '--config', config];
  for (const folders of [['first', ''], [null, 'second'], []]) {
    writeFileSync(config, JSON.stringify({ folders }));
    assert.match(error(file, flags), /Required user_config\.folders is missing/);
    assert.equal(existsSync(received), false);
  }
  const folders = ['first', 'second'];
  writeFileSync(config, JSON.stringify({ folders }));
  check(file, flags);
  assert.deepEqual(JSON.parse(readFileSync(received, 'utf8')), folders);
});

test('invalid options produce usage status 2', () => {
  for (const args of [['--timeout', '-10'], ['--protocol', 'weird'], ['--require-tool', 'hello'], ['--unknown']]) {
    check('examples/hello', args, 2);
  }
});

test('Action reports outputs, summary and a nonzero exit for missing tools', async () => {
  const output = join(root, 'out');
  const summary = join(root, 'summary');
  const env = { INPUT_BUNDLE: await fixture(), INPUT_RUN: 'true', INPUT_PROTOCOL: 'modern', 'INPUT_REQUIRE-TOOLS': 'hello',
    GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: summary };
  assert.equal(execute(['action.cjs'], env).status, 0);
  assert.match(readFileSync(output, 'utf8'), /result=pass\nprotocol=2026-07-28\ntool-count=1/);
  assert.match(readFileSync(summary, 'utf8'), /MCP Compat · pass/);
  assert.match(readFileSync(summary, 'utf8'), /\| UTC \| Check \| Result \|/);
  assert.equal(execute(['action.cjs'], { ...env, 'INPUT_REQUIRE-TOOLS': 'absent' }).status, 1);
  assert.match(readFileSync(output, 'utf8'), /result=fail/);
  assert.match(readFileSync(summary, 'utf8'), /<details open>[\s\S]*Missing required tool: absent/);
  assert.equal(execute(['action.cjs'], { ...env, 'INPUT_REQUIRE-TOOLS': 'absent, export, absent' }).status, 1);
  assert.match(readFileSync(summary, 'utf8'), /Missing required tools: absent, export(?:[\s|<]|$)/);
});

test('interactive mode streams timestamps and exits on a pipe', () => {
  const result = execute(['dist/cli.cjs', 'check', 'examples/hello', '--run', '--interactive'], { CI: '' });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /\d{2}:\d{2}:\d{2}\.\d{3}  PASS\s+bundle/);
  assert.match(result.stdout, /PASS\s+tools\s+1 tool discovered/);
  assert.match(result.stdout, /PASS  \d+ ms  \d{4}-\d{2}-\d{2} UTC/);
  assert.doesNotMatch(result.stdout, /\x1b|Enter quit/);
  check('examples/hello', ['--interactive'], 2);
});

test('JSON stays machine readable alongside a standalone HTML report', () => {
  const out = join(root, 'report with spaces.html');
  const json = check('examples/hello', ['--run', '--report', out]);
  assert.deepEqual(json.tools, ['hello']);
  assert.deepEqual(Object.keys(json.checks[0]), ['stage', 'status', 'message']);
  assert.equal('events' in json, false);
  const html = readFileSync(out, 'utf8');
  assert.match(html, /<details><summary>Discovered tools \(1\)/);
  assert.match(html, /<li>hello<\/li>/);
  assert.match(html, /<time role="cell">\d\d:\d\d:\d\d\.\d\d\d/);
  assert.doesNotMatch(html, /<script|<link |<iframe|<img /i);
  assert.match(check('examples/hello', ['--report', out], 2).error, /already exists/);
  assert.equal(readFileSync(out, 'utf8'), html);
  check('examples/hello', ['--report', join(root, 'nope.md')], 2);
});

test('failed checks distinguish real archive permissions from a proposed repair', async () => {
  const manifest = structuredClone(example);
  manifest.compatibility = { platforms: ['linux'] };
  manifest.server = { type: 'binary', entry_point: 'bin/demo', mcp_config: { command: '${__dirname}/bin/demo' } };
  const archive = await zip([['manifest.json', JSON.stringify(manifest)], ['bin/demo', 'file', 0o100640]]);
  const out = join(root, 'permissions.html');
  const result = execute(['dist/cli.cjs', 'check', archive, '--report', out]);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /0640 -> 0740/);
  assert.match(readFileSync(out, 'utf8'), /Observed .*0640.*Suggested .*0740/);
  assert.match(error(archive), /execute bit/);
});

test('untrusted tool names are plain text in a local report and omitted from action summaries', async () => {
  const injected = '</li><script>alert(1)</script>';
  const path = await fixture({ server: hello.replace('tools: [tool]', `tools: [tool, { ...tool, name: ${JSON.stringify(injected)} }]`) });
  const out = join(root, 'escaped.html');
  assert.ok(check(path, ['--run', '--report', out]).tools.includes(injected));
  const html = readFileSync(out, 'utf8');
  assert.doesNotMatch(html, /<script/);
  assert.match(html, /&lt;script&gt;/);
  const summary = join(root, 'escaped.md');
  assert.equal(execute(['action.cjs'], { INPUT_BUNDLE: path, INPUT_RUN: 'true',
    GITHUB_OUTPUT: join(root, 'outputs'), GITHUB_STEP_SUMMARY: summary }).status, 0);
  assert.doesNotMatch(readFileSync(summary, 'utf8'), /alert\(1\)/);
});
