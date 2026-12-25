import { basename, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';

export const plain = text => String(text).replace(/[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/g, ' ').slice(0, 500);

// Keep presentation metadata out of the stable JSON and Action interfaces.
export function presentation(path) {
  return { name: plain(basename(resolve(path))), started: new Date().toISOString(), events: new Map() };
}

export function detail(check, report) {
  if (check.stage === 'tools' && check.status === 'pass' && report.tools) {
    const n = report.tools.length;
    return `${n} tool${n === 1 ? '' : 's'} discovered`;
  }
  return check.message + (check.fix ? ' Fix: ' + check.fix : '');
}

export function suiteSummary(report) {
  const s = report.toolTests;
  if (!s) return '';
  if (s.dryRun) return 'Dry run · ' + s.failed + ' invalid · no tool calls';
  return s.passed + ' passed · ' + s.failed + ' failed · ' + s.skipped + ' skipped · ' +
    s.covered + '/' + (report.tools?.length ?? '—') + ' tools with passing tests';
}

export function terminal(view, { color = false, live = false } = {}) {
  const paint = (code, s) => color ? `\x1b[${code}m${s}\x1b[0m` : s;
  const tone = { pass: 32, fail: 31, skip: 90, warn: 33 };
  const time = iso => paint(90, iso.slice(11, 23) + '  ');
  function header(report) {
    const host = `${report.platform}/${report.arch}  ${report.mode}`;
    return `${paint('1;34', 'MCP Compat')} ${paint(90, report.version)}    ${view.name}    ${host}`;
  }
  function row(c, report) {
    const event = view.events.get(c);
    const stamp = live ? time(event.at) : '';
    let message = detail(c, report);
    if (event.permission) {
      const { path, actual, suggested } = event.permission;
      const target = c.message.split(' ')[0].padEnd(6);
      message = `${target}  ${plain(path)}  ${actual} -> ${suggested}  missing owner execute bit.` + (c.fix ? ' ' + c.fix : '');
    }
    return stamp + paint(tone[c.status], c.status.toUpperCase().padEnd(5)) +
      '  ' + c.stage.padEnd(9) + message;
  }
  function footer(report) {
    const verdict = report.ok ? 'PASS' : 'FAIL';
    return (report.toolTests ? suiteSummary(report) + '\n' : '') + paint(report.ok ? '1;32' : '1;31', verdict) +
      `  ${report.durationMs} ms` + (live ? '  ' + view.started.slice(0, 10) + ' UTC' : '');
  }
  if (live) {
    return {
      start: report => console.log(header(report)),
      step: (check, report) => console.log(row(check, report)),
      finish: report => console.log(footer(report)),
    };
  }
  return {
    format: report => [
      header(report), ...report.checks.map(c => row(c, report)), footer(report)
    ].join('\n'),
  };
}

// A redirected stream or CI job must always finish unattended.
export async function inspectResult(view, report) {
  if (!process.stdin.isTTY || !process.stdout.isTTY || process.env.CI) return;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    for await (const line of promptLines(rl)) {
      if (line === '' || line === 'q') break;
      if (line === 'd') {
        for (const c of report.checks) {
          const event = view.events.get(c);
          console.log(`${event.at}  ${c.stage}  ${detail(c, report)}`);
          if (event.permission) console.log('  Restore the execute bit in the archive before distribution.');
        }
      } else if (line === 't') {
        console.log(report.tools?.map(plain).join('\n') || 'No tools listed.');
      }
    }
  } finally {
    rl.close();
  }
}

async function* promptLines(rl) {
  rl.setPrompt('d details   t tools   Enter quit  > ');
  rl.prompt();
  for await (const line of rl) {
    yield line.trim().toLowerCase();
    rl.prompt();
  }
}
