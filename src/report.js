import mark from '../docs/mark.svg';
import { detail, plain, suiteSummary } from './terminal.js';

const escape = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const safe = s => escape(plain(s));
const count = report => report.tools === null ? '—' : String(report.tools.length);
const host = report => `${report.platform}/${report.arch}`;
const clock = (view, check) => view.events.get(check).at.slice(11, 23);

export function junitReport(view, report) {
  const xml = value => safe(value).toWellFormed().replace(/[\ufffe\uffff]/g, '').replaceAll('"', '&quot;');
  const cases = (report.toolTests?.cases ?? []).map(c => ({ ...c, group: c.tool }));
  for (const c of report.checks) {
    if (c.caseIndex !== undefined || (report.toolTests && c.status !== 'fail')) continue;
    cases.push({ name: c.stage + ' ' + (cases.length + 1), group: 'compat', status: c.status, reason: c.message });
  }
  const count = status => cases.filter(c => c.status === status).length;
  const lines = cases.map(c => {
    const result = c.status === 'fail' ? '<failure message="' + xml(c.reason) + '"/>' :
      c.status === 'skip' ? '<skipped/>' : '';
    return '  <testcase classname="' + xml(c.group) + '" name="' + xml(c.name) +
      '" time="' + (c.durationMs ?? 0) / 1000 + '">' + result + '</testcase>';
  });
  return '<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="' + xml(view.name) +
    '" tests="' + cases.length + '" failures="' + count('fail') + '" skipped="' + count('skip') +
    '" time="' + report.durationMs / 1000 + '">\n' + lines.join('\n') + '\n</testsuite>\n';
}

export function actionSummary(view, report) {
  // Keep untrusted text inside HTML code blocks rather than Markdown links or tables.
  const status = report.ok ? 'pass' : 'fail';
  const checks = report.checks.map(c =>
    `| ${clock(view, c)} | ${c.stage} | **${c.status}** |`);
  const messages = report.checks.map(c => {
    const perm = view.events.get(c).permission;
    return `${c.stage.padEnd(9)}${detail(c, report)}` +
      (perm ? `\n         ${perm.actual} -> ${perm.suggested} (add owner execute)` : '');
  });
  const text = escape(messages.join('\n').slice(0, 30000));
  return [
    `### MCP Compat · ${status}`, '',
    `${host(report)} · ${report.mode} · ${report.durationMs} ms · MCP ${report.protocol ?? '—'} · Tools ${count(report)}`, '',
    ...(report.toolTests ? [suiteSummary(report), ''] : []),
    '| UTC | Check | Result |', '| --- | --- | --- |', ...checks.slice(0, 50),
    ...(checks.length > 50 ? ['','See the job log for additional checks.'] : []), '',
    `<details${report.ok ? '' : ' open'}><summary>Diagnostics</summary>`, '',
    `<pre>${text}</pre>`, '', '</details>', ''
  ].join('\n');
}

const css = `
:root{color-scheme:light dark;--paper:#fff;--ink:#192331;--dim:#556477;--line:#d7dfe9;--bg:#f5f7fa;--pass:#157044;--fail:#b2262e;--warn:#975207;--blue:#245dae}
@media(prefers-color-scheme:dark){:root{--paper:#101419;--ink:#edf1f7;--dim:#a0acbd;--line:#323c48;--bg:#171e26;--pass:#67d397;--fail:#ff9188;--warn:#edbd70;--blue:#83b4ff}}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.55 system-ui,sans-serif}
main{max-width:980px;padding:0 32px;margin:auto}
header,footer,.heading,nav,header span{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
header,footer,.heading{justify-content:space-between}
header{padding:24px 0;border-bottom:1px solid var(--line)}
header strong{font-size:17px;letter-spacing:-.04em}
header svg{width:27px;height:27px}
code,time,.state,summary,li{font:14px/1.65 ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",monospace}
time,small,footer,dt,.skip{color:var(--dim);font-size:13px}
h1{font-size:clamp(22px,4vw,32px);line-height:1.2;letter-spacing:-.04em;margin:0;overflow-wrap:anywhere;min-width:0}
.heading{margin:40px 0 24px}
h2{font-size:18px;letter-spacing:-.025em;margin:32px 0 12px}
dl{margin:0;display:grid;grid-template-columns:repeat(5,1fr);gap:18px;background:var(--bg);padding:18px 20px;border-radius:5px}
dd{margin:3px 0 0}
.row{display:grid;grid-template-columns:128px 100px 84px 1fr;align-items:baseline;gap:8px;padding:14px 0;border-bottom:1px solid var(--line);overflow-wrap:anywhere}
.row small{font-size:13px;font-family:system-ui,sans-serif}
.state{font-weight:700;text-transform:uppercase;letter-spacing:.04em}
.pass{color:var(--pass)}.fail{color:var(--fail)}.warn{color:var(--warn)}
details{border-bottom:1px solid var(--line);padding:12px 0}
summary{color:var(--blue);cursor:pointer;font-weight:600}
summary:focus-visible{outline:2px solid var(--blue);outline-offset:3px}
p,li{overflow-wrap:anywhere}
details p{margin:12px 0}
ul{columns:2;list-style:none;padding:0}
li{break-inside:avoid;padding:3px 0}
footer{border-top:1px solid var(--line);margin:44px 0 24px;padding-top:16px}
@media(max-width:760px){main{padding:0 18px}dl{grid-template-columns:1fr 1fr}.row{grid-template-columns:112px 1fr 60px}.row>div{grid-column:1/-1}.labels{display:none}ul{columns:1}}
@media print{.row{break-inside:avoid}main{padding:0}}
`;

export function htmlReport(view, report) {
  const outcome = report.ok ? 'pass' : 'fail';
  const fields = [['Host', host(report)], ['Mode', report.mode], ['Duration', report.durationMs + ' ms'],
    ['MCP revision', report.protocol ?? '—'], ['Tools', count(report)]];
  const rows = report.checks.map(c => `<div class="row" role="row">
    <time role="cell">${clock(view, c)}</time><code role="cell">${c.stage}</code>
    <span role="cell" class="state ${c.status}">${c.status}</span><div role="cell">${safe(detail(c, report))}</div>
  </div>`);
  const fixes = new Map();
  for (const { permission: p } of view.events.values()) if (p) fixes.set(p.path, p);
  const modes = [...fixes.values()].map(p => `<details open><summary>Launcher permissions</summary>
    <p><code>${safe(p.path)}</code></p>
    <p>Observed <code class="fail">${p.actual}</code> &nbsp; Suggested <code class="pass">${p.suggested}</code></p>
    <p>${report.repair?.path === p.path ? 'Owner execute restored and SHA-256 verified. The publisher should preserve this permission in future builds.' : 'Use --fix on the matching Unix host or set owner execute when packing the launcher.'}</p></details>`);
  const tools = report.tools?.length ? `<details><summary>Discovered tools (${count(report)})</summary>
    <ul>${report.tools.map(name => `<li>${safe(name)}</li>`).join('')}</ul></details>` : '';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${safe(view.name)} · MCP Compat · ${outcome}</title><style>${css}</style></head>
<body><main>
<header><span>${mark}<strong>MCP Compat</strong><small>v${report.version}</small></span>
<time>${view.started.slice(0, 19).replace('T', ' ')} UTC</time></header>
<div class="heading"><h1>${safe(view.name)}</h1><span class="state ${outcome}">${outcome}</span></div>
<dl>${fields.map(([k, v]) => `<div><dt>${k}</dt><dd><code>${safe(v)}</code></dd></div>`).join('')}</dl>
${report.toolTests ? '<p>' + safe(suiteSummary(report)) + '</p>' : ''}
<h2>Checks</h2><section role="table" aria-label="Check results">
<div class="row labels" role="row">${['Time (UTC)', 'Stage', 'Result', 'Details'].map(label => `<small role="columnheader">${label}</small>`).join('')}</div>
${rows.join('\n')}</section>
${modes.join('\n')}${tools}
<details><summary>Run details</summary><p>${report.mode === 'static' ? 'The server was not run.' : report.toolTests ? 'Tool calls attempted ' + report.toolTests.called + '. Only the specified cases were checked.' : 'Runtime checks apply only to the host shown above. Tool discovery does not call tools.'}</p>
<p>Started <code>${view.started}</code></p></details>
<footer><span>MCP Compat · Local report</span><span>${report.checks.length} check results</span></footer>
</main></body></html>\n`;
}
