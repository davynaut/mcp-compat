import { relative, resolve, sep } from 'node:path';
import { plain } from './terminal.js';

export function repair(stage, message) {
  if (stage === 'schemas') return 'Check the tool schema and its JSON Schema draft. References must resolve offline.';
  if (stage === 'call') return 'Check the named case, advertised schemas and actual tool behavior in a trusted test environment.';
  if (stage === 'repair') return 'Use a trusted, user-owned bundle on the matching Unix host. Rebuild unsafe or incompatible launchers.';
  if (/execute bit/.test(message)) return 'Use --fix on the matching Unix host or pack the launcher with owner execute permission.';
  if (/missing file/.test(message)) return 'Match the manifest path and letter case to a file in the packed archive. Check ignore rules.';
  if (stage === 'binary') return 'Build for the indicated OS and CPU. Use platform_overrides for different launchers or limit compatibility.platforms.';
  if (/Invalid baseline/.test(message)) return 'Generate a new snapshot from the last known working release.';
  if (stage === 'contract') {
    if (/now required/.test(message)) return 'Keep the new field optional and default it on the server, or version the tool.';
    if (/removed/.test(message)) return 'Keep the previous name as an alias until clients migrate.';
    return 'Keep accepting inputs from the earlier release or publish a versioned tool.';
  }
  if (/missing required tool/i.test(message)) return 'Compare tools/list with manifest.tools and the required tools in CI.';
  if (/Invalid manifest/.test(message)) return 'Validate the listed fields against the declared manifest version, then repack.';
  if (/HTTP 40[13]/.test(message)) return 'Use an authorized endpoint. This probe does not send credentials.';
  if (stage === 'runtime') return 'Check the runtime and endpoint first. Try --protocol legacy to isolate a negotiation error.';
  if (stage === 'tools') return 'Inspect tools/list for unique names and object input schemas on every page.';
  return 'Check the bundle root and manifest, then rebuild the archive and rerun the check.';
}

const clean = s => plain(s).replaceAll('##[', '# [').replaceAll('%', '%25');
const property = s => clean(s).replaceAll(',', '%2C').replaceAll(':', '%3A');

export function annotations(options, report) {
  let file = '';
  if (!options.url) {
    const root = process.env.GITHUB_WORKSPACE || process.cwd();
    const path = relative(root, resolve(options.path)).split(sep).join('/');
    if (path && !path.startsWith('..') && !path.includes(':') && path.length < 480) {
      file = ',file=' + property(path.endsWith('.mcpb') ? path : path + '/manifest.json');
    } else if (!path) file = ',file=manifest.json';
  }
  return report.checks.filter(c => ['fail', 'warn'].includes(c.status))
    .sort((a, b) => Number(a.status === 'warn') - Number(b.status === 'warn'))
    .slice(0, 10).map(c => {
      const level = c.status === 'fail' ? 'error' : 'warning';
      const source = ['files', 'bundle', 'binary'].includes(c.stage) ? file : '';
      return `::${level} title=MCP Compat · ${c.stage}${source}::${clean(c.message)}${c.fix ? ' ' + clean(c.fix) : ''}`;
    });
}

// Badge text is derived from the check mode and runner, never the name of a remote server.
export function badge(report) {
  const os = { win32: 'Windows', darwin: 'macOS', linux: 'Linux' }[report.platform] ?? 'host';
  const label = report.mode === 'http' ? 'MCP HTTP' : report.mode === 'static' ? 'MCP package' : `MCP ${os} ${report.arch}`;
  const warning = report.checks.some(c => c.status === 'warn');
  const state = !report.ok ? 'failed' : warning ? 'review' : 'passed';
  const color = !report.ok ? '#bb3344' : warning ? '#935900' : '#11764c';
  const left = label.length * 7 + 16, width = left + 60;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="22" role="img" aria-label="${label} ${state}">
  <title>${label} ${state}</title>
  <clipPath id="r"><rect width="${width}" height="22" rx="4"/></clipPath>
  <g clip-path="url(#r)"><rect width="${left}" height="22" fill="#324154"/><rect x="${left}" width="60" height="22" fill="${color}"/></g>
  <g fill="white" text-anchor="middle" font-family="Verdana,Arial,sans-serif" font-size="11">
    <text x="${left/2}" y="15">${label}</text><text x="${left+30}" y="15">${state}</text>
  </g>
</svg>\n`;
}
