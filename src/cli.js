import { parseArgs } from 'node:util';
import { appendFile, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { checkFiles, openBundle, Problem } from './bundle.js';
import { fixLauncher } from './repair.js';
import { fixArchive } from './pack-repair.js';
import { probe } from './protocol.js';
import { plain, presentation, terminal, inspectResult } from './terminal.js';
import { htmlReport, actionSummary, junitReport } from './report.js';
import { initTests, loadSuite, testTools, validateToolSchemas } from './tool-tests.js';
import { endpoint } from './http.js';
import { compareBaseline, snapshot } from './contracts.js';
import { architectures, inspectLaunchers } from './binary.js';
import { annotations, badge, repair } from './diagnostics.js';
import pkg from '../package.json' with { type: 'json' };

const usage = `MCP Compat ${pkg.version}  |  Check a bundle or MCP endpoint

  mcp-compat check <file.mcpb | directory> [options]
  mcp-compat http <https://host/mcp> [options]

  --arch CPU            Check native launchers against x64, arm64, ia32, arm or riscv64
  --snapshot FILE.json  Save tool input contracts from a successful discovery
  --baseline FILE.json  Compare discovery with an earlier snapshot
  --badge FILE.svg      Write a status badge for this check
  --run                 Launch a trusted stdio server (off by default)
  --fix                 Repair owner execute on a trusted native launcher and recheck
                        In place for directories, new .fixed folder for archives
  --fix-archive FILE    Repair an unsigned bundle before signing, writing a new .mcpb
  --tool-tests FILE     Call only tools in a trusted JSON test suite (local needs --run)
  --validate-schemas    Compile all discovered input and output schemas without calls
  --dry-run             Validate the suite after discovery without calling tools
  --require-all-tools   Fail before calls if any discovered tool lacks a case
  --junit FILE.xml      Write JUnit results for CI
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

async function optionsFor(args) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
    arch: { type: 'string' }, snapshot: { type: 'string' }, 'fix-archive': { type: 'string' },
    baseline: { type: 'string' }, badge: { type: 'string' },
    'tool-tests': { type: 'string' }, 'dry-run': { type: 'boolean' },
    'validate-schemas': { type: 'boolean' },
    'require-all-tools': { type: 'boolean' }, junit: { type: 'string' },
    run: { type: 'boolean' }, json: { type: 'boolean' }, fix: { type: 'boolean' },
    interactive: { type: 'boolean' }, report: { type: 'string' },
    'require-tool': { type: 'string', multiple: true }, config: { type: 'string' },
    protocol: { type: 'string' }, timeout: { type: 'string' }
  } });
  const http = positionals[0] === 'http';
  const fixArchive = values['fix-archive'];
  if (fixArchive !== undefined && (http || values.run || values.fix || !/\.mcpb$/i.test(fixArchive))) {
    throw new Problem('Use --fix-archive with a new .mcpb output and a local static check.');
  }
  if (positionals.length !== 2 || (!http && positionals[0] !== 'check') || !positionals[1]) {
    throw new Problem('Use mcp-compat check <bundle.mcpb | directory> or mcp-compat http <URL>.');
  }
  if (http && (values.arch || values.config || values.run)) throw new Problem('Use --arch, --config and --run only with local bundles.');
  if (values.fix && (http || values['dry-run'] || (values.arch && values.arch !== process.arch))) {
    throw new Problem('Use --fix only with a trusted local bundle for this host, outside of dry runs.');
  }
  if (values.arch !== undefined && !architectures.includes(values.arch)) throw new Problem('Invalid --arch. Use ' + architectures.join(', ') + '.');
  if (values.run && values.arch && values.arch !== process.arch) throw new Problem('Use a static check for a different CPU architecture.');
  if (values.badge !== undefined && !/\.svg$/i.test(values.badge)) throw new Problem('Use --badge with a new .svg file.');
  if (values.snapshot !== undefined && !/\.json$/i.test(values.snapshot)) throw new Problem('Use --snapshot with a new .json file.');
  if (values.baseline === '') throw new Problem('Provide a snapshot for --baseline.');
  if (values.junit !== undefined && !/\.xml$/i.test(values.junit)) throw new Problem('Use --junit with a new .xml file.');
  if (values['tool-tests'] === '' || ((values['dry-run'] || values['require-all-tools']) && !values['tool-tests'])) {
    throw new Problem('Provide --tool-tests with a JSON suite.');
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
  if (!http && !values.run && (values.config || values['require-tool'] || protocol !== 'auto' || values.baseline || values.snapshot || values['tool-tests'] || values['validate-schemas'])) {
    throw new Problem('Config, tool checks and protocol selection require --run on local bundles.');
  }
  return { path: http ? 'HTTP endpoint' : positionals[1], url: http ? endpoint(positionals[1]) : null,
    tests: values['tool-tests'] ? await loadSuite(values['tool-tests']) : undefined,
    validateSchemas: Boolean(values['validate-schemas']),
    dryRun: Boolean(values['dry-run']), requireAll: Boolean(values['require-all-tools']), junit: values.junit,
    arch: values.arch, snapshot: values.snapshot, baseline: values.baseline, badge: values.badge,
    run: http || Boolean(values.run), fix: Boolean(values.fix), fixArchive, protocol, timeout,
    require: values['require-tool'] ?? [], config: values.config,
    interactive: values.interactive, report: values.report, json: values.json };
}

const explain = error => error instanceof Problem ? plain(error.message) : 'Check failed unexpectedly. Check launch arguments and file permissions.';

async function check(options, view, live) {
  const start = performance.now();
  const report = { ok: false, platform: process.platform, arch: process.arch, version: pkg.version,
    mode: options.url ? 'http' : options.run ? 'run' : 'static', protocol: null, tools: null, checks: [] };
  const contracts = options.snapshot || options.baseline ? new Map() : null;
  if (options.tests) report.toolTests = initTests(options);
  let stage = 'bundle', bundle;
  live?.start(report);
  const add = (status, message, permission, caseIndex) => {
    const c = { stage, status, message: plain(message) };
    if (caseIndex !== undefined) c.caseIndex = caseIndex;
    if (status === 'fail') c.fix = repair(stage, c.message);
    report.checks.push(c);
    view.events.set(c, { at: new Date().toISOString(), permission });
    live?.step(c, report);
  };
  async function inspect() {
    if (!options.url) {
      bundle = await openBundle(options.path);
      add('pass', `MCPB ${bundle.version} · ${bundle.entries.size} files · ${bundle.manifest.server.type}`);
      stage = 'files';
      const files = checkFiles(bundle);
      const { errors, warnings, platforms, permissions } = files;
      for (const message of warnings) add('warn', message);
      stage = 'binary';
      const binaries = await inspectLaunchers(bundle, platforms, options);
      for (const { status, message } of binaries) add(status, message);
      stage = 'files';
      if (options.fix || options.fixArchive) {
        for (const message of errors.slice(0, 20)) add(permissions.has(message) ? 'warn' : 'fail', message, permissions.get(message));
        stage = 'repair';
        const result = options.fixArchive ? await fixArchive(bundle, files, binaries, options) :
          await fixLauncher(bundle, files, binaries, options.path);
        if (result) {
          const { change } = result;
          report.repair = change;
          await bundle.dispose();
          bundle = result.bundle;
          add('pass', change.path + ' ' + change.before + ' -> ' + change.after +
            ' · verified unchanged SHA-256' + (change.archive ? ' · wrote ' + presentation(options.fixArchive).name :
              change.copy ? ' · extracted to ' + view.name + '.fixed' : ' · in place'));
        } else add('pass', 'Owner execute already set. No changes needed.');
        stage = 'files';
      } else {
        for (const message of errors.slice(0, 20)) add('fail', message, permissions.get(message));
      }
      if (report.checks.some(c => c.status === 'fail')) return;
      add('pass', 'Launch paths checked for ' + platforms.join(', '));
      if (options.run && !platforms.includes(process.platform)) throw new Problem('The manifest does not support this operating system.');
    }
    if (!options.run) {
      stage = 'runtime';
      add('skip', 'Static only. Use --run for a trusted bundle.');
    } else {
      stage = 'runtime';
      const onHandshake = version => {
        add('pass', `Negotiated MCP ${version} on ${process.platform}/${process.arch}`);
        stage = 'tools';
      };
      const onDiscovery = async session => {
        if (report.tools === null) add('skip', 'Server does not advertise tools.');
        else add('pass', `${report.tools.length} discovered${report.tools.length ? ' · ' + report.tools.join(', ') : ''}`);
        if (options.validateSchemas) {
          stage = 'schemas';
          if (!await validateToolSchemas(session, add)) return;
        }
        if (options.baseline) {
          stage = 'contract';
          const changes = await compareBaseline(options.baseline, contracts, report.protocol);
          for (const c of changes.filter(c => c.status === 'fail').concat(changes.filter(c => c.status !== 'fail')).slice(0, 50)) {
            add(c.status, c.message);
          }
          if (changes.length > 50) add('warn', 'Showing up to 50 changes, failures first.');
          if (changes.some(c => c.status === 'fail')) return;
          add('pass', 'No breaking changes found in the checked input fields.');
        }
        if (options.tests) {
          stage = 'call';
          await testTools({ options, report, add, ...session });
        }
      };
      await probe(bundle, options, report, {
        contracts, onHandshake, onDiscovery, onWarning: message => add('warn', message)
      });
    }
    report.ok = !report.checks.some(c => c.status === 'fail');
  }
  try {
    await inspect();
  } catch (error) {
    add('fail', explain(error));
  } finally {
    try { await bundle?.dispose(); }
    catch { stage = 'cleanup'; add('fail', 'Temporary bundle cleanup failed.'); report.ok = false; }
    report.durationMs = Math.round(performance.now() - start);
  }
  const outputFailure = message => {
    const error = new Problem(message);
    // Keep the completed check available to machine callers when an optional
    // report file cannot be created. This preserves the actual check result
    // instead of replacing it with only the file-system error.
    error.report = report;
    throw error;
  };
  if (options.junit) {
    try { await writeFile(options.junit, junitReport(view, report), { flag: 'wx', mode: 0o600 }); }
    catch { outputFailure('Could not write JUnit report. Use a new .xml file in an existing directory.'); }
  }
  if (report.ok && options.snapshot) {
    try { await writeFile(options.snapshot, snapshot(contracts, report.protocol), { flag: 'wx', mode: 0o600 }); }
    catch { outputFailure('Could not write snapshot. Use a new file in an existing directory and keep it under 8 MiB.'); }
  }
  if (options.badge) {
    try { await writeFile(options.badge, badge(report), { flag: 'wx', mode: 0o644 }); }
    catch { outputFailure('Could not write badge. Use a new file in an existing directory.'); }
  }
  return report;
}

export async function runAction() {
  const input = key => process.env['INPUT_' + key.toUpperCase()]?.trim();
  try {
    if (Boolean(input('bundle')) === Boolean(input('endpoint'))) throw new Problem('Set exactly one of bundle or endpoint.');
    const args = input('endpoint') ? ['http', input('endpoint')] : ['check', input('bundle')];
    for (const flag of ['run', 'fix', 'validate-schemas', 'dry-run', 'require-all-tools']) {
      if (!['true', 'false'].includes(input(flag) ?? 'false')) throw new Problem(flag + ' must be true or false.');
      if (input(flag) === 'true') args.push('--' + flag);
    }
    for (const key of ['timeout', 'protocol', 'config', 'badge', 'baseline', 'snapshot', 'arch', 'tool-tests', 'junit', 'fix-archive']) {
      if (input(key)) args.push('--' + key + '=' + input(key));
    }
    for (const tool of (input('require-tools') ?? '').split(/[,\n]/)) {
      if (tool.trim()) args.push('--require-tool=' + tool.trim());
    }
    const options = await optionsFor(args);
    const view = presentation(options.path);
    const report = await check(options, view);
    console.log(terminal(view).format(report).replaceAll('##[', '# ['));
    if (input('annotations') !== 'false') {
      for (const line of annotations(options, report)) console.log(line);
    }
    const result = report.ok ? 'pass' : 'fail';
    const suite = report.toolTests;
    if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT,
      `result=${result}\nprotocol=${report.protocol ?? ''}\ntool-count=${report.tools?.length ?? ''}\n` +
      (suite ? `tests-passed=${suite.passed}\ntests-failed=${suite.failed}\ntests-skipped=${suite.skipped}\ntools-covered=${suite.covered}\n` : ''));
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
  try { options = await optionsFor(args); }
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
  let report;
  try { report = await check(options, view, options.interactive ? display : undefined); }
  catch (error) {
    if (options.json) {
      const result = { ok: false, error: explain(error) };
      if (error?.report) result.report = error.report;
      console.log(JSON.stringify(result));
    }
    else console.error(explain(error));
    process.exitCode = 2;
    return;
  }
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
