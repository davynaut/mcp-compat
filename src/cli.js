import { parseArgs } from 'node:util';
import { appendFile, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { checkFiles, openBundle, Problem } from './bundle.js';
import { probe } from './protocol.js';
import { plain, presentation, terminal, inspectResult } from './terminal.js';
import { htmlReport, actionSummary } from './report.js';
import pkg from '../package.json' with { type: 'json' };

const usage = `MCP Compat ${pkg.version}  |  Test an MCP bundle on this machine

  mcp-compat check <file.mcpb | directory> [options]

  --run                 Launch a trusted stdio server (off by default)
  --require-tool NAME   Require a discovered tool, repeatable (needs --run)
  --config FILE         JSON object of test user_config values (needs --run)
  --protocol MODE       auto (default), modern, or legacy
  --timeout MS          Total handshake and tool budget, 10000 by default
  --json                Write a machine-readable report
  --interactive         Stream checks with UTC times and inspect results in a TTY
  --report FILE.html    Create a standalone HTML report without overwriting files
  --help, -h            Show this message
  --version, -v         Print the CLI version

  Exit 0 = passed, 1 = incompatible or check failed, 2 = invalid options.
  --run executes the bundle with your OS permissions. It is not a sandbox.`;

function optionsFor(args) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
    run: { type: 'boolean' }, json: { type: 'boolean' },
    interactive: { type: 'boolean' }, report: { type: 'string' },
    'require-tool': { type: 'string', multiple: true }, config: { type: 'string' },
    protocol: { type: 'string' }, timeout: { type: 'string' }
  } });
  if (positionals.length !== 2 || positionals[0] !== 'check' || !positionals[1]) {
    throw new Problem('Use mcp-compat check <bundle.mcpb | directory>.');
  }
  const timeout = Number(values.timeout ?? 10000);
  if (values.interactive && values.json) throw new Problem('Choose --interactive or --json.');
  if (values.report !== undefined && !/\.html?$/i.test(values.report)) {
    throw new Problem('Use --report with a new .html file.');
  }
  if (!Number.isSafeInteger(timeout) || timeout < 100 || timeout > 120000) {
    throw new Problem('Timeout must be an integer between 100 and 120000 ms.');
  }
  const protocol = values.protocol ?? 'auto';
  if (!['auto', 'modern', 'legacy'].includes(protocol)) throw new Problem('Protocol must be auto, modern or legacy.');
  if (!values.run && (values.config || values['require-tool'] || protocol !== 'auto')) {
    throw new Problem('Config, tool requirements and protocol selection require --run.');
  }
  return { path: positionals[1], run: Boolean(values.run), protocol, timeout,
    require: values['require-tool'] ?? [], config: values.config,
    interactive: values.interactive, report: values.report, json: values.json };
}

const explain = error => error instanceof Problem ? plain(error.message) : 'Check failed unexpectedly. Check launch arguments and file permissions.';

async function check(options, view, live) {
  const start = performance.now();
  const report = { ok: false, platform: process.platform, arch: process.arch, version: pkg.version,
    mode: options.run ? 'run' : 'static', protocol: null, tools: null, checks: [] };
  let stage = 'bundle', bundle;
  live?.start(report);
  const add = (status, message, permission) => {
    const c = { stage, status, message: plain(message) };
    report.checks.push(c);
    view.events.set(c, { at: new Date().toISOString(), permission });
    live?.step(c, report);
  };
  try {
    bundle = await openBundle(options.path);
    add('pass', `MCPB ${bundle.version} · ${bundle.entries.size} files · ${bundle.manifest.server.type}`);
    stage = 'files';
    const { errors, warnings, platforms, permissions } = checkFiles(bundle);
    for (const message of warnings) add('warn', message);
    if (errors.length) {
      for (const message of errors.slice(0, 20)) add('fail', message, permissions.get(message));
      return report;
    }
    add('pass', 'Launch paths checked for ' + platforms.join(', '));
    if (!options.run) {
      stage = 'runtime';
      add('skip', 'Static only. Use --run for a trusted bundle.');
    } else {
      stage = 'runtime';
      if (!platforms.includes(process.platform)) throw new Problem('The manifest does not support this operating system.');
      await probe(bundle, options, report, version => {
        add('pass', `Negotiated MCP ${version} on ${process.platform}/${process.arch}`);
        stage = 'tools';
      });
      if (report.tools === null) add('skip', 'Server does not advertise tools.');
      else add('pass', `${report.tools.length} discovered${report.tools.length ? ' · ' + report.tools.join(', ') : ''}`);
    }
    report.ok = true;
  } catch (error) {
    add('fail', explain(error));
  } finally {
    try { await bundle?.dispose(); }
    catch { stage = 'cleanup'; add('fail', 'Temporary bundle cleanup failed.'); report.ok = false; }
    report.durationMs = Math.round(performance.now() - start);
  }
  return report;
}

export async function runAction() {
  const input = key => process.env['INPUT_' + key.toUpperCase()]?.trim();
  try {
    const args = ['check', input('bundle') ?? ''];
    if (!['true', 'false'].includes(input('run') ?? 'false')) throw new Problem('run must be true or false.');
    if (input('run') === 'true') args.push('--run');
    for (const key of ['timeout', 'protocol', 'config']) if (input(key)) args.push('--' + key + '=' + input(key));
    for (const tool of (input('require-tools') ?? '').split(/[,\n]/)) {
      if (tool.trim()) args.push('--require-tool=' + tool.trim());
    }
    const options = optionsFor(args);
    const view = presentation(options.path);
    const report = await check(options, view);
    console.log(terminal(view).format(report).replaceAll('##[', '# ['));
    const result = report.ok ? 'pass' : 'fail';
    if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT,
      `result=${result}\nprotocol=${report.protocol ?? ''}\ntool-count=${report.tools?.length ?? ''}\n`);
    if (process.env.GITHUB_STEP_SUMMARY) {
      await appendFile(process.env.GITHUB_STEP_SUMMARY, actionSummary(view, report));
    }
    process.exitCode = report.ok ? 0 : 1;
  } catch (error) {
    console.error('MCP Compat: ' + (error instanceof Problem ? explain(error) : 'Invalid inputs or inaccessible runner output.'));
    process.exitCode = 2;
  }
}

async function main(args) {
  if (args.includes('-h') || args.includes('--help')) return console.log(usage);
  if (args.includes('-v') || args.includes('--version')) return console.log(pkg.version);
  let options;
  try { options = optionsFor(args); }
  catch (error) {
    const message = error instanceof Problem ? explain(error) : 'Invalid option. See --help.';
    if (args.includes('--json')) console.log(JSON.stringify({ ok: false, error: message }));
    else console.error('MCP Compat: ' + message);
    process.exitCode = 2;
    return;
  }
  const view = presentation(options.path);
  const color = process.stdout.isTTY && process.env.TERM !== 'dumb' && !('NO_COLOR' in process.env);
  const display = terminal(view, { color, live: options.interactive });
  const report = await check(options, view, options.interactive ? display : undefined);
  if (options.report) {
    try {
      await writeFile(options.report, htmlReport(view, report), { flag: 'wx', mode: 0o600 });
    } catch (error) {
      const message = error.code === 'EEXIST' ? 'Report already exists. Choose a new filename.' :
        'Could not write report. Check the directory and permissions.';
      if (options.json) console.log(JSON.stringify({ ok: false, error: message, report }));
      else console.error('MCP Compat: ' + message);
      process.exitCode = 2;
      return;
    }
  }
  if (options.interactive) {
    display.finish(report);
    await inspectResult(view, report);
  } else {
    console.log(options.json ? JSON.stringify(report, null, 2) : display.format(report));
  }
  process.exitCode = report.ok ? 0 : 1;
}

if (require.main === module) main(process.argv.slice(2));
