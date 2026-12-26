import { Problem } from './bundle.js';

function headerValue(value) {
  const s = String(value);
  if (/[^\x20-\x7e]/.test(s) || s.trim() !== s || (s.startsWith('=?base64?') && s.endsWith('?='))) {
    return '=?base64?' + Buffer.from(s).toString('base64') + '?=';
  }
  return s;
}

// MCP 2026-07-28 requires Mcp-Name and limits mirrored arguments to static property paths.
export function mirroredHeaders(name, schema, args) {
  const headers = { 'Mcp-Name': headerValue(name) };
  const seen = new Set();
  const invalid = () => { throw new Problem('Invalid or oversized x-mcp-header annotation or value.'); };
  function walk(node, value, reachable, depth) {
    if (!node || typeof node !== 'object') return;
    if (depth > 64) invalid();
    if (Object.hasOwn(node, 'x-mcp-header')) {
      const suffix = node['x-mcp-header'];
      if (!reachable || !depth || typeof suffix !== 'string' ||
          !/^[!#$%&'*+.^_`|~0-9a-z-]+$/i.test(suffix) || seen.has(suffix.toLowerCase()) ||
          !['string', 'boolean', 'integer'].includes(node.type)) invalid();
      seen.add(suffix.toLowerCase());
      if (value !== undefined) {
        if (node.type === 'integer' ? !Number.isSafeInteger(value) : typeof value !== node.type) invalid();
        headers['Mcp-Param-' + suffix] = headerValue(value);
      }
    }
    for (const [k, child] of Object.entries(node)) {
      if (k === 'properties' && child && typeof child === 'object') {
        for (const [key, field] of Object.entries(child)) {
          const next = value != null && Object.hasOwn(value, key) ? value[key] : undefined;
          walk(field, next, reachable, depth + 1);
        }
      } else if (!['examples', 'enum', 'default', 'const'].includes(k)) walk(child, undefined, false, depth + 1);
    }
  }
  walk(schema, args, true, 0);
  if (Buffer.byteLength(JSON.stringify(headers)) > 8192) invalid();
  return headers;
}

export function endpoint(raw) {
  let url;
  try { url = new URL(raw); } catch { throw new Problem('Provide a valid HTTP endpoint URL.'); }
  if (url.username || url.password || url.hash || url.search)
    throw new Problem('Use a plain endpoint URL without credentials, query or fragment.');
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' &&
      ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
    throw new Problem('Use HTTPS for remote MCP servers. HTTP is only allowed on loopback.');
  return url;
}

function decode(text) {
  try { return JSON.parse(text); }
  catch { throw new Problem('Invalid JSON from MCP endpoint. Check the /mcp route.'); }
}

async function message(response, id) {
  const type = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
  const stream = type === 'text/event-stream';
  if (type !== 'application/json' && !stream) throw new Problem('Expected application/json or text/event-stream.');
  if (!response.body) throw new Problem('Empty HTTP response from MCP endpoint.');
  const decoder = new TextDecoder();
  let data = '', size = 0, trailingCR = false;
  function parseFrame(frame) {
    const event = frame.split('\n').filter(s => s.startsWith('data:')).map(s => s.slice(5).trimStart()).join('\n');
    if (!event) return undefined;
    const value = decode(event);
    return value?.id === id && !value.method ? value : undefined;
  }
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > 4194304) throw new Problem('HTTP response exceeds 4 MiB.');
    let text = decoder.decode(chunk, { stream: true });
    if (!stream) {
      data += text;
      continue;
    }
    if (!text) continue;
    // A bare CR ends a line immediately. Consume the LF if a CRLF spans chunks.
    if (trailingCR && text.startsWith('\n')) text = text.slice(1);
    trailingCR = text.endsWith('\r');
    data += text.replace(/\r\n?/g, '\n');
    const frames = data.split('\n\n');
    data = frames.pop();
    for (const frame of frames) {
      const value = parseFrame(frame);
      if (value !== undefined) return { reply: value };
    }
  }
  const tail = data + decoder.decode();
  if (stream) {
    const value = parseFrame(tail);
    if (value !== undefined) return { reply: value, missingBlankLine: true };
    throw new Problem('Event stream ended without the matching RPC response.');
  }
  return { reply: decode(tail) };
}

// POST only. Never follow a redirect carrying a session ID or send caller credentials.
export function httpTransport(url, mode, onWarning) {
  let sequence = 0, session, version;
  let warnedAboutFraming = false;
  function headers(method, revision) {
    const h = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
    if (method) h['Mcp-Method'] = method;
    if (revision) h['MCP-Protocol-Version'] = revision;
    if (session) h['Mcp-Session-Id'] = session;
    return h;
  }
  async function post(method, params, ms, extra, notification = false) {
    if (ms <= 0) throw new Problem(`Timed out before ${method}. Increase --timeout.`);
    const id = notification ? undefined : ++sequence;
    const discovering = method === 'server/discover';
    const fallback = discovering && mode === 'auto';
    const revision = discovering ? params._meta['io.modelcontextprotocol/protocolVersion'] : version;
    const signal = AbortSignal.timeout(ms);
    let response;
    try {
      response = await fetch(url, {
        method: 'POST', headers: { ...headers(method, revision), ...extra }, redirect: 'manual', signal,
        body: JSON.stringify({ jsonrpc: '2.0', id, method, params })
      });
      if (fallback && [400, 404, 405, 406, 415, 422, 501].includes(response.status)) return null;
      if (!response.ok) throw new Problem(`HTTP ${response.status} on ${method}. Check the endpoint and its access requirements.`);
      if (notification) {
        if (response.status !== 202) throw new Problem('Expected HTTP 202 for notifications/initialized.');
        return;
      }
      const { reply, missingBlankLine } = await message(response, id);
      if (reply?.jsonrpc !== '2.0' || reply.id !== id ||
          Object.hasOwn(reply, 'error') === Object.hasOwn(reply, 'result') ||
          (reply.error !== undefined && !Number.isInteger(reply.error?.code)))
        throw new Problem('Malformed HTTP JSON-RPC response or mismatched request ID.');
      if (missingBlankLine && !warnedAboutFraming) {
        warnedAboutFraming = true;
        onWarning('Recovered an SSE response missing its final blank line. End each event with a blank line so other clients receive it.');
      }
      if (method === 'initialize' && reply.result) {
        session = response.headers.get('mcp-session-id');
        version = reply.result.protocolVersion;
      }
      if (discovering && reply.result) version = revision;
      return reply;
    } catch (error) {
      if (error instanceof Problem) throw error;
      if (signal.aborted && fallback) return null;
      throw new Problem(signal.aborted ? `Timed out waiting for ${method}. Increase --timeout.` :
        'Could not reach the MCP endpoint. Check its address and TLS configuration.');
    } finally {
      await response?.body?.cancel().catch(() => {});
    }
  }
  return {
    request: post,
    send: ({ method }, ms) => post(method, undefined, ms, undefined, true),
    async close() {
      if (!session) return;
      try {
        const response = await fetch(url, { method: 'DELETE', redirect: 'manual',
          headers: headers(null, version), signal: AbortSignal.timeout(750) });
        await response.body?.cancel();
      } catch { /* Session deletion is optional on legacy servers. */ }
    }
  };
}
