// An offline stdio example supporting both modern discovery and legacy initialization.
const { createInterface } = require('node:readline');
const serverInfo = { name: 'hello', version: '1.0.0' };
const capabilities = { tools: {} };
const tool = { name: 'hello', description: 'Return a greeting', inputSchema: { type: 'object', properties: {} },
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false } };
const modern = '2026-07-28';
const legacy = '2025-11-25';
let initialized = false;
createInterface({ input: process.stdin }).on('line', line => {
  const { id, method, params } = JSON.parse(line);
  if (method === 'notifications/initialized') initialized = true;
  if (id == null) return;
  const send = data => console.log(JSON.stringify({ jsonrpc: '2.0', id, ...data }));
  const result = value => send({ result: value });
  if (method === 'initialize') return result({ protocolVersion: legacy, capabilities, serverInfo });
  const meta = params?._meta;
  const current = meta?.['io.modelcontextprotocol/protocolVersion'] === modern;
  if (method === 'server/discover' && current && meta['io.modelcontextprotocol/clientInfo'] &&
      meta['io.modelcontextprotocol/clientCapabilities']) {
    return result({ supportedVersions: [modern], capabilities, _meta: { 'io.modelcontextprotocol/serverInfo': serverInfo } });
  }
  if (current || initialized) {
    if (method === 'ping') return result({});
    if (method === 'tools/list') return result({ tools: [tool] });
    if (method === 'tools/call' && params.name === 'hello') return result({ content: [{ type: 'text', text: 'Hello!' }] });
  }
  send({ error: { code: -32601, message: 'Unknown method' } });
});
