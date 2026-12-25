// Offline after setup. Only run reviewed releases on a disposable host, never in a PR job.
import { createHash } from 'node:crypto';
import { createServer } from 'node:net';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { once } from 'node:events';
import { mkdir, readFile, writeFile, mkdtemp, cp } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const packages = {
  'everything-old': '@modelcontextprotocol/server-everything@2025.12.18',
  'everything-new': '@modelcontextprotocol/server-everything@2.5.0',
  'fs-old': '@modelcontextprotocol/server-filesystem@2025.12.18',
  'fs-new': '@modelcontextprotocol/server-filesystem@2.5.0',
  memory: '@modelcontextprotocol/server-memory@2.2.4',
  thinking: '@modelcontextprotocol/server-sequential-thinking@2.2.2',
  'pw-server': '@playwright/mcp@0.0.88',
  'context-server': '@upstash/context7-mcp@4.9.20',
};
export const indexes = [1, 2, 3, 4, 5, 7, 8, 13, 15, 16, 17, 18];
const json = async path => JSON.parse(await readFile(path, 'utf8'));
const root = fileURLToPath(new URL('../', import.meta.url));
const cli = join(root, 'dist/cli.cjs');
const toolSuite = join(root, 'examples/everything.tests.json');
const archiveList = (await json(join(root, 'docs/field-tests/2026-12-25/windows.json'))).publisherBundles;
const [labArg, targetArg, optIn] = process.argv.slice(2);
if (!labArg || !targetArg) throw Error('Use node scripts/field-test.js LAB NEW_OUTPUT [--run|--servers|--prepare]');
const lab = resolve(labArg), target = resolve(targetArg);
if (optIn === '--prepare') {
  // Print pinned setup without installing or executing anything.
  console.log('npm install --ignore-scripts --save-exact ' +
    Object.entries(packages).map(([alias, spec]) => alias + '@npm:' + spec).join(' '));
  for (const i of indexes) console.log(`archives/${i}.mcpb  ${archiveList[i].sha}  ${archiveList[i].url}`);
  process.exit(0);
}
await mkdir(target);
const workspace = await mkdtemp(join(lab, 'probe-'));
const home = join(workspace, 'home');
await mkdir(home);
const sandbox = join(workspace, 'fixture');
await mkdir(sandbox);
const env = { PATH: dirname(process.execPath), HOME: home, USERPROFILE: home, APPDATA: home,
  LOCALAPPDATA: home, TEMP: home, TMP: home, TMPDIR: home, CI: 'true', LANG: 'en_US.UTF-8',
  SYSTEMROOT: process.env.SYSTEMROOT, PATHEXT: process.env.PATHEXT };
const report = { at: new Date().toISOString(), checker: (await json(join(root, 'package.json'))).version,
  node: process.version, os: process.platform, cpu: process.arch, cases: [] };
async function run(meta, ...args) {
  let out;
  try {
    out = await promisify(execFile)(process.execPath, [cli, ...args, '--json', '--timeout', '20000'],
      { env, cwd: workspace, timeout: 45000, windowsHide: true });
  } catch (err) {
    if (err.code !== 1) throw err;
    out = err;
  }
  const data = JSON.parse(out.stdout);
  if (JSON.stringify(data).includes(home) || JSON.stringify(data).includes(lab)) throw Error('Local path in output');
  const row = { ...meta, ok: data.ok, mode: data.mode, ms: data.durationMs,
    protocol: data.protocol, tools: data.tools?.length ?? null,
    checks: data.checks.filter(c => c.status === 'fail' || c.status === 'warn' || c.stage === 'binary') };
  if (data.toolTests) row.toolTests = data.toolTests;
  report.cases.push(row);
  console.log(row.kind, row.name, row.version, data.ok ? 'pass' : 'flag', row.tools ?? '-', row.checks.find(c => c.status === 'fail')?.message ?? '');
  return data;
}
for (const i of optIn === '--servers' ? [] : indexes) {
  const entry = archiveList[i];
  const file = join(lab, 'archives', i + '.mcpb');
  if (createHash('sha256').update(await readFile(file)).digest('hex') !== entry.sha) throw Error('Digest mismatch ' + i);
  const meta = { name: entry.repo, version: entry.tag, url: entry.page, file: entry.name, sha256: entry.sha };
  const result = await run({ ...meta, kind: 'archive' }, 'check', file);
  if (result.ok && optIn === '--run' && [7, 13, 16].includes(i))
    await run({ ...meta, kind: 'bundle' }, 'check', file, '--run');
}
if (optIn === '--run' || optIn === '--servers') {
  const lock = await json(join(lab, 'package-lock.json'));
  const document = join(sandbox, 'sample.txt');
  const fsSuite = join(workspace, 'filesystem.tests.json');
  await writeFile(document, 'MCP Compat sample');
  await writeFile(fsSuite, JSON.stringify({ version: 1, tests: [
    { name: 'List the fixture', tool: 'list_directory', arguments: { path: sandbox },
      expect: { text: '[FILE] sample.txt' } },
    { name: 'Read the fixture', tool: 'read_text_file', arguments: { path: document },
      expect: { text: 'MCP Compat sample', structuredContent: { content: 'MCP Compat sample' } } },
  ] }));
  const launch = { 'fs-old': [sandbox], 'fs-new': [sandbox], 'pw-server': ['--headless', '--isolated'],
    'context-server': ['--transport', 'stdio'] };
  for (const [alias, spec] of Object.entries(packages)) {
    const source = join(lab, 'node_modules', alias);
    const pkg = await json(join(source, 'package.json'));
    if (pkg.name + '@' + pkg.version !== spec) throw Error('Version mismatch ' + alias);
    const meta = { name: pkg.name, version: pkg.version, url: 'https://www.npmjs.com/package/' + pkg.name + '/v/' + pkg.version,
      integrity: lock.packages['node_modules/' + alias].integrity };
    const adapter = join(workspace, alias);
    await cp(source, adapter, { recursive: true });
    const entry = Object.values(pkg.bin)[0].replace(/^\.\//, '');
    await writeFile(join(adapter, 'manifest.json'), JSON.stringify({
      manifest_version: '0.3', name: alias, version: pkg.version, description: 'Local npm test adapter',
      author: { name: 'MCP Compat' }, server: { type: 'node', entry_point: entry,
        mcp_config: { command: 'node', args: ['${__dirname}/' + entry, ...(launch[alias] ?? [])] } }
    }), { flag: 'wx' });
    const flags = ['check', adapter, '--run'];
    if (alias === 'everything-new') flags.push('--tool-tests', toolSuite);
    if (alias === 'fs-new') flags.push('--tool-tests', fsSuite);
    const snap = join(target, alias + '.json');
    const result = await run({ ...meta, kind: 'npm' }, ...flags,
      ...(alias.endsWith('-old') ? ['--protocol', 'legacy', '--snapshot', snap] : []));
    if (alias.endsWith('-new') && result.ok) {
      const previous = alias.replace('-new', '-old');
      const old = report.cases.find(c => c.kind === 'npm' && c.name === pkg.name && c.version !== pkg.version);
      if (old?.ok) {
        const pinned = [...flags, '--protocol', 'legacy'];
        const current = await run({ ...meta, kind: 'reference' }, ...pinned, '--snapshot', snap);
        if (!current.ok || old.protocol !== current.protocol) throw Error('No matching protocol for ' + spec);
        await run({ ...meta, kind: 'comparison', from: old.version, alias }, ...pinned, '--baseline', join(target, previous + '.json'));
      }
    }
    if (alias === 'everything-new') await testHttp(meta, join(source, entry));
  }
}
await writeFile(join(target, 'results.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
if (optIn === '--servers') {
  const probes = report.cases.filter(c => c.kind !== 'comparison');
  const changes = report.cases.filter(c => c.kind === 'comparison');
  if (probes.some(c => !c.ok) || changes.length !== 2 ||
      changes.some(c => !c.checks.some(k => k.stage === 'contract' && k.status === 'fail')))
    throw Error('Field results changed. Review the uploaded checks.');
}

async function testHttp(meta, entry) {
  const reservation = createServer();
  reservation.listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const port = reservation.address().port;
  await new Promise(done => reservation.close(done));
  const child = spawn(process.execPath, [entry, 'streamableHttp'], { cwd: workspace,
    windowsHide: true, env: { ...env, HOST: '127.0.0.1', PORT: String(port) }, stdio: ['ignore', 'ignore', 'pipe'] });
  try {
    await new Promise((ready, fail) => {
      const timer = setTimeout(() => fail(Error('HTTP server startup timed out')), 15000);
      child.on('exit', () => { clearTimeout(timer); fail(Error('HTTP server exited')); });
      let output = '';
      child.stderr.on('data', chunk => {
        output = (output + chunk.toString()).slice(-2048);
        if (output.includes('listening on')) { clearTimeout(timer); ready(); }
      });
    });
    for (const protocol of ['modern', 'legacy']) {
      await run({ ...meta, kind: 'endpoint', requested: protocol }, 'http', 'http://127.0.0.1:' + port + '/mcp', '--protocol', protocol, '--tool-tests', toolSuite);
    }
  } finally {
    if (child.exitCode === null) child.kill();
  }
}
