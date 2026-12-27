import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, sep } from 'node:path';
import { Problem, launchConfig } from './bundle.js';
import { httpTransport } from './http.js';
import { shape } from './contracts.js';
import pkg from '../package.json' with { type: 'json' };

const modern = '2026-07-28';
const legacy = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const clientInfo = { name: 'mcp-compat', version: pkg.version };
const _meta = {
  'io.modelcontextprotocol/protocolVersion': modern,
  'io.modelcontextprotocol/clientInfo': clientInfo,
  'io.modelcontextprotocol/clientCapabilities': {},
};
const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);

export async function resolveLaunch(bundle, file) {
  const { root, manifest } = bundle;
  const config = launchConfig(manifest.server, process.platform);
  let input = {};
  if (file) {
    try { input = JSON.parse(await readFile(file, 'utf8')); }
    catch { throw new Problem('Could not read --config as JSON.'); }
    if (!record(input)) throw new Problem('--config must contain a JSON object.');
  }
  const vars = new Map([['__dirname', root], ['/', sep], ['pathSeparator', sep], ['HOME', homedir()]]);
  for (const [key, option] of Object.entries(manifest.user_config ?? {})) {
    const value = Object.hasOwn(input, key) ? input[key] : option.default;
    const values = Array.isArray(value) ? value : [value];
    if (option.required && (!values.length || values.some(item => item == null || item === ''))) {
      throw new Problem(`Required user_config.${key} is missing. Provide a test value with --config.`);
    }
    if (option.type === 'number' && value !== undefined) {
      if (!Number.isFinite(value)) throw new Problem(`user_config.${key} must be a number.`);
      if (value < option.min) throw new Problem(`user_config.${key} must be at least ${option.min}.`);
      if (value > option.max) throw new Problem(`user_config.${key} must be at most ${option.max}.`);
    }
    vars.set('user_config.' + key, value ?? '');
  }
  function expand(str) {
    return str.replace(/\$\{([^}]+)\}/g, (_, name) => {
      if (!vars.has(name) || Array.isArray(vars.get(name))) throw new Problem(`Cannot expand ${name} in this position.`);
      return String(vars.get(name));
    });
  }
  const args = config.args.flatMap(arg => {
    const key = arg.match(/^\$\{([^}]+)\}$/)?.[1];
    if (Array.isArray(vars.get(key))) return vars.get(key).map(String);
    return [expand(arg)];
  });
  const env = Object.create(null);
  for (const name of ['PATH', 'SYSTEMROOT', 'COMSPEC', 'PATHEXT', 'TEMP', 'TMP', 'TMPDIR',
    'HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'LANG', 'LC_ALL']) {
    if (process.env[name]) env[name] = process.env[name];
  }
  for (const [key, value] of Object.entries(config.env)) env[key] = expand(value);
  let command = expand(config.command);
  if (bundle.entries.has(command)) command = join(root, command);
  if (command === 'node' || (process.platform === 'win32' && command === 'node.exe')) command = process.execPath;
  return { command, args, env };
}

// One in-flight client request. The transport never copies server logs or config into reports.
function connect(child) {
  let pending, failure, seq = 0, buffer = '';
  const fail = problem => {
    failure ??= problem;
    pending?.finish(failure);
  };
  const send = message => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
  child.stderr.resume();
  child.on('error', error => fail(new Problem(error.code === 'ENOENT'
    ? 'Launch command not found. Install the runtime or fix the platform override.'
    : 'Server could not start. Check its executable permissions and platform.')));
  child.on('exit', code => fail(new Problem(`Server exited before completing checks (exit ${code ?? 'signal'}). Run your launcher locally for details.`)));
  child.stdin.on('error', () => fail(new Problem('Server closed its input early.')));
  child.stdout.on('error', () => fail(new Problem('Reading server output failed.')));
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    buffer += chunk;
    while (!failure) {
      const end = buffer.indexOf('\n');
      if ((end < 0 ? buffer.length : end) > 4194304) return fail(new Problem('Server message exceeds 4 MiB.'));
      if (end < 0) break;
      const line = buffer.slice(0, end).trim();
      buffer = buffer.slice(end + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch {
        return fail(new Problem('Non-JSON output on stdout. Send server logs to stderr.'));
      }
      if (!record(msg) || msg.jsonrpc !== '2.0') return fail(new Problem('Expected a JSON-RPC 2.0 message.'));
      if (typeof msg.method === 'string') {
        if (msg.id != null) send(msg.method === 'ping' ? { id: msg.id, result: {} } :
          { id: msg.id, error: { code: -32601, message: 'Method not supported' } });
      } else if (pending && msg.id === pending.id) {
        if (Object.hasOwn(msg, 'result') === Object.hasOwn(msg, 'error') ||
            (msg.error !== undefined && !Number.isInteger(msg.error?.code))) {
          return fail(new Problem('Malformed JSON-RPC response.'));
        }
        pending.finish(null, msg);
      }
    }
    if (failure) child.stdout.pause();
  });
  function request(method, params, ms) {
    return new Promise((resolve, reject) => {
      if (failure) return reject(failure);
      if (ms <= 0) return reject(new Problem(`Timed out before ${method}. Increase --timeout.`));
      const id = ++seq;
      const timer = setTimeout(() => {
        if (method === 'server/discover') pending.finish(null, null);
        else pending.finish(new Problem(`Timed out waiting for ${method}. Check startup or increase --timeout.`));
      }, ms);
      pending = { id, finish(error, value) {
        clearTimeout(timer);
        pending = undefined;
        if (error) reject(error);
        else resolve(value);
      } };
      send({ id, method, params });
    });
  }
  return { request, send };
}

function result(reply, method) {
  if (reply.error) throw new Problem(`${method} failed (JSON-RPC ${reply.error.code}).`);
  if (!record(reply.result)) throw new Problem(`Invalid ${method} response.`);
  return reply.result;
}

async function negotiate(rpc, remaining, mode) {
  if (mode !== 'legacy') {
    const limit = mode === 'modern' ? remaining() : Math.min(2500, Math.ceil(remaining() / 2));
    const reply = await rpc.request('server/discover', { _meta }, limit);
    if (reply && !reply.error) {
      const data = result(reply, 'server/discover');
      if (!Array.isArray(data.supportedVersions) || !data.supportedVersions.includes(modern)) {
        throw new Problem('server/discover did not advertise a supported modern protocol.');
      }
      return { version: modern, capabilities: data.capabilities };
    }
    if (mode === 'modern' || reply?.error?.code === -32022) {
      if (!reply) throw new Problem('Timed out waiting for server/discover.');
      result(reply, 'server/discover');
    }
  }
  const reply = await rpc.request('initialize', { protocolVersion: legacy[0], clientInfo, capabilities: {} }, remaining());
  const data = result(reply, 'initialize');
  if (!legacy.includes(data.protocolVersion)) throw new Problem('Unsupported initialize protocol version.');
  if (!data.serverInfo?.name || !data.serverInfo?.version) throw new Problem('initialize is missing serverInfo name or version.');
  await rpc.send({ method: 'notifications/initialized' }, remaining());
  return { version: data.protocolVersion, capabilities: data.capabilities };
}

async function listTools(rpc, version, remaining, contracts, wanted, definitions) {
  const names = new Set(), cursors = new Set();
  let contractBytes = 0;
  let cursor;
  for (let page = 0; page < 100; page++) {
    const params = version === modern ? { _meta } : {};
    if (cursor !== undefined) params.cursor = cursor;
    const data = result(await rpc.request('tools/list', params, remaining()), 'tools/list');
    if (!Array.isArray(data.tools)) throw new Problem('tools/list must return a tools array.');
    for (const tool of data.tools) {
      if (typeof tool?.name !== 'string' || !tool.name.trim()) {
        throw new Problem('Each tool needs a name and object inputSchema.');
      }
      if (tool.inputSchema?.type !== 'object') {
        if (wanted === null) throw new Problem('Tool "' + tool.name + '": Invalid or unsupported input schema.');
        throw new Problem('Each tool needs a name and object inputSchema.');
      }
      if (names.has(tool.name)) throw new Problem('Duplicate tool name in tools/list.');
      names.add(tool.name);
      if (wanted === null || wanted?.has(tool.name)) {
        const { inputSchema, annotations } = tool;
        const def = { inputSchema, annotations };
        if (Object.hasOwn(tool, 'outputSchema')) def.outputSchema = tool.outputSchema;
        contractBytes += Buffer.byteLength(JSON.stringify(def));
        if (contractBytes > 8 * 1024 * 1024) throw new Problem('Selected schemas and contracts exceed 8 MiB.');
        definitions.set(tool.name, def);
      }
      if (contracts) {
        const fields = shape(tool.inputSchema);
        contractBytes += Buffer.byteLength(tool.name) + Buffer.byteLength(JSON.stringify(fields));
        if (contractBytes > 8 * 1024 * 1024) throw new Problem('Tool contracts exceed 8 MiB.');
        contracts.set(tool.name, fields);
      }
      if (names.size > 10000) throw new Problem('Tool list exceeds 10,000 entries.');
    }
    cursor = data.nextCursor;
    if (cursor === undefined) return [...names].sort();
    if (typeof cursor !== 'string' || !cursor || cursors.has(cursor)) throw new Problem('Invalid or repeated tools/list cursor.');
    cursors.add(cursor);
  }
  throw new Problem('Too many tools/list pages.');
}

async function stop(child) {
  // A failed launcher may already have emitted close by the time negotiation rejects.
  if (child.pid && child.exitCode === null && child.signalCode === null) {
    await new Promise(resolve => {
      const kill = setTimeout(() => {
        if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
      }, 300);
      const limit = setTimeout(resolve, 1000);
      child.once('close', () => {
        clearTimeout(kill);
        clearTimeout(limit);
        resolve();
      });
      child.stdin.end();
    });
  }
  child.stdin.destroy();
  child.stdout.destroy();
  child.stderr.destroy();
}

export async function probe(bundle, options, report, { contracts, onHandshake, onDiscovery, onWarning }) {
  const deadline = Date.now() + options.timeout;
  let child, rpc;
  try {
    if (options.url) rpc = httpTransport(options.url, options.protocol, onWarning);
    else {
      const { command, args, env } = await resolveLaunch(bundle, options.config);
      child = spawn(command, args, { cwd: bundle.root, env, shell: false, windowsHide: true });
      rpc = connect(child);
    }
    const remaining = () => deadline - Date.now();
    const { version, capabilities } = await negotiate(rpc, remaining, options.protocol);
    if (!record(capabilities)) throw new Problem('Handshake is missing server capabilities.');
    report.protocol = version;
    onHandshake(version);
    // null requests all definitions; undefined keeps ordinary discovery lightweight.
    const wanted = options.validateSchemas ? null : options.tests && new Set(options.tests.map(t => t.tool));
    const definitions = new Map();
    report.tools = null;
    if (Object.hasOwn(capabilities, 'tools')) {
      if (!record(capabilities.tools)) throw new Problem('Invalid tools capability.');
      report.tools = await listTools(rpc, version, remaining, contracts, wanted, definitions);
    }
    const required = new Set([...(bundle?.manifest.tools ?? []).map(t => t.name), ...options.require]);
    const discovered = new Set(report.tools ?? []);
    const missing = [...required].filter(name => !discovered.has(name));
    if (missing.length) {
      const label = missing.length === 1 ? 'tool' : 'tools';
      throw new Problem(`Missing required ${label}: ${missing.join(', ')}`);
    }
    await onDiscovery({
      definitions, remaining,
      call: (test, ms, headers) => rpc.request('tools/call', {
        ...(version === modern ? { _meta } : {}), name: test.tool, arguments: test.arguments,
      }, ms, headers),
    });
  } finally {
    if (child) await stop(child);
    else await rpc?.close();
  }
}
