import { createHash } from 'node:crypto';
import { open } from 'node:fs/promises';
import { Problem } from './bundle.js';

const limit = 8 * 1024 * 1024;
const maxDepth = 32;
const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const own = (v, key) => Object.hasOwn(v, key);
const unique = items => [...new Set(items)].sort();

// Save field shapes, never descriptions, example values, defaults or credentials.
export function shape(schema, depth = 0) {
  if (!record(schema) || depth > maxDepth) return { opaque: true };
  const node = {};
  if (schema.type) node.types = unique([].concat(schema.type).filter(t => typeof t === 'string'));
  if (Array.isArray(schema.required)) node.required = unique(schema.required.filter(t => typeof t === 'string'));
  if (record(schema.properties)) node.properties = Object.fromEntries(
    Object.keys(schema.properties).sort().map(k => [k, shape(schema.properties[k], depth + 1)]));
  if (schema.items) node.items = shape(schema.items, depth + 1);
  if (schema.additionalProperties === false) node.closed = true;
  const choices = own(schema, 'const') ? [schema.const] : schema.enum;
  if (Array.isArray(choices)) node.choices = unique(choices.map(v =>
    createHash('sha256').update(JSON.stringify(v)).digest('hex')));
  for (const key of ['minimum', 'maximum', 'minLength', 'maxLength', 'minItems', 'maxItems']) {
    if (Number.isFinite(schema[key])) node[key] = schema[key];
  }
  if (['$ref', 'oneOf', 'allOf', 'anyOf', 'not', 'pattern', 'if'].some(k => own(schema, k))) node.opaque = true;
  return node;
}

export function snapshot(contracts, protocol) {
  const tools = [...contracts].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  const text = JSON.stringify({ format: 'mcp-compat/1', protocol, tools: Object.fromEntries(tools) }, null, 2) + '\n';
  if (Buffer.byteLength(text) > limit) throw new Problem('Tool snapshot exceeds 8 MiB.');
  return text;
}

function valid(s, depth = 0) {
  if (!record(s)) return false;
  // Beyond the limit, accept only the terminal marker emitted by shape().
  if (depth > maxDepth) return s.opaque === true && Object.keys(s).length === 1;
  for (const key of ['types', 'required', 'choices']) {
    if (own(s, key) && (!Array.isArray(s[key]) || s[key].some(i => typeof i !== 'string'))) return false;
  }
  return (!own(s, 'items') || valid(s.items, depth + 1)) &&
    (!own(s, 'properties') || (record(s.properties) && Object.values(s.properties).every(v => valid(v, depth + 1))));
}

async function readBaseline(file) {
  try {
    const handle = await open(file, 'r');
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size > limit) throw new Error();
      const data = JSON.parse(await handle.readFile('utf8'));
      if (data?.format !== 'mcp-compat/1' || !record(data.tools) ||
          Object.values(data.tools).some(t => !valid(t) || !t.types?.includes('object'))) throw new Error();
      return data;
    } finally { await handle.close(); }
  } catch {
    throw new Problem('Invalid baseline. Supply an MCP Compat snapshot of at most 8 MiB.');
  }
}

export async function compareBaseline(file, contracts, protocol) {
  const { tools: before, protocol: previous } = await readBaseline(file);
  const changes = [];
  let partial = false;
  const mismatch = previous && protocol && previous !== protocol;
  const fail = message => changes.push({ status: 'fail', message });
  function walk(old, now, path) {
    if (old.opaque || now.opaque) partial = true;
    const allows = type => now.types.includes(type) || (type === 'integer' && now.types.includes('number'));
    if (now.types && (!old.types || old.types.some(t => !allows(t))))
      fail(`${path} narrowed its accepted types from ${old.types?.join('|') || 'any'} to ${now.types.join('|')}.`);
    if (now.choices && (!old.choices || old.choices.some(v => !now.choices.includes(v)))) fail(`${path} restricts allowed values.`);
    for (const key of now.required ?? []) {
      if (!old.required?.includes(key)) fail(`${path}.${key} is now required.`);
    }
    if (now.closed && !old.closed) fail(`${path} now rejects additional properties.`);
    // Only the old schema determines which numeric inputs existing clients could send.
    const integerBounds = old.types?.includes('integer') && !old.types.includes('number');
    for (const key of ['minimum', 'maximum', 'minLength', 'maxLength', 'minItems', 'maxItems']) {
      if (!own(now, key)) continue;
      if (now[key] === 0 && (key === 'minLength' || key === 'minItems')) continue;
      let bound = old[key];
      if (integerBounds && Number.isFinite(bound)) {
        if (key === 'minimum') bound = Math.ceil(bound);
        if (key === 'maximum') bound = Math.floor(bound);
      }
      if (!own(old, key) || (key.startsWith('min') ? now[key] > bound : now[key] < bound))
        fail(`${path} tightened ${key}.`);
    }
    for (const [key, value] of Object.entries(old.properties ?? {})) {
      if (!own(now.properties ?? {}, key)) fail(`${path}.${key} was removed from the input schema.`);
      else walk(value, now.properties[key], path + '.' + key);
    }
    if (now.items) walk(old.items ?? {}, now.items, path + '[]');
  }
  for (const [name, old] of Object.entries(before)) {
    if (!contracts.has(name)) fail(`Tool "${name}" was removed.`);
    else walk(old, contracts.get(name), name);
  }
  if (partial) changes.push({ status: 'warn', message: 'Complex constraints detected. Review references, patterns and composition manually.' });
  if (mismatch) changes.unshift({ status: 'warn', message: 'The negotiated protocol changed. Pin the same --protocol for both runs before attributing a difference to a release.' });
  return changes;
}
