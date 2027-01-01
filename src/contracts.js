import { createHash } from 'node:crypto';
import { open } from 'node:fs/promises';
import { Problem } from './bundle.js';

const limit = 8 * 1024 * 1024;
const maxDepth = 32;
const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const own = (v, key) => Object.hasOwn(v, key);
const unique = items => [...new Set(items)].sort();
const typeList = type => unique([].concat(type).filter(t => typeof t === 'string'));
const sizeBounds = ['minLength', 'maxLength', 'minItems', 'maxItems', 'minProperties', 'maxProperties'];
const numericBounds = [
  ['minimum', 'exclusiveMinimum'],
  ['maximum', 'exclusiveMaximum'],
];
const hashChoice = text => createHash('sha256').update(text).digest('hex');
const legacyChoices = Symbol('legacyChoices');

// JSON objects are unordered, including objects nested inside arrays.
function sortKeys(_, value) {
  if (!record(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]));
}

// Save field shapes, never descriptions, example values, defaults or credentials.
export function shape(schema, depth = 0) {
  if (!record(schema) || depth > maxDepth) return { opaque: true };
  const node = {};
  if (schema.type) node.types = typeList(schema.type);
  if (Array.isArray(schema.required)) node.required = unique(schema.required.filter(t => typeof t === 'string'));
  if (record(schema.properties)) node.properties = Object.fromEntries(
    Object.keys(schema.properties).sort().map(k => [k, shape(schema.properties[k], depth + 1)]));
  if (schema.items) node.items = shape(schema.items, depth + 1);
  if (schema.additionalProperties === false) node.closed = true;
  if (record(schema.additionalProperties) && schema.additionalProperties.type) {
    const types = typeList(schema.additionalProperties.type);
    if (types.length) node.valueTypes = types;
  }
  if (schema.uniqueItems === true) node.uniqueItems = true;
  const choices = own(schema, 'const') ? [schema.const] : schema.enum;
  if (Array.isArray(choices)) node.choices = unique(choices.map(value => {
    const raw = JSON.stringify(value);
    if (value === null || typeof value !== 'object') return hashChoice(raw);
    const sorted = JSON.stringify(value, sortKeys);
    // Keep original hashes in memory for older snapshots. JSON omits symbol keys.
    if (raw !== sorted) (node[legacyChoices] ??= new Set()).add(hashChoice(raw));
    return hashChoice(sorted);
  }));
  for (const key of [...numericBounds.flat(), ...sizeBounds]) {
    if (Number.isFinite(schema[key])) node[key] = schema[key];
  }
  // With a tuple prefix, false only forbids items beyond that prefix.
  if (schema.items === false && (!node.types || node.types.includes('array'))) {
    if (schema.prefixItems?.length) node.opaque = true;
    else node.maxItems = 0;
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
  for (const key of ['types', 'valueTypes', 'required', 'choices']) {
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

function allowsAdditionalKey(node) {
  if (!Number.isFinite(node.maxProperties)) return true;
  // Required keys outside properties are themselves checked by additionalProperties.
  const declared = (node.required ?? []).filter(key => own(node.properties ?? {}, key));
  return declared.length < node.maxProperties;
}

function effectiveBound(node, inclusiveKey, exclusiveKey, tighter) {
  const inclusive = node[inclusiveKey];
  const exclusive = node[exclusiveKey];
  if (Number.isFinite(exclusive) &&
      (!Number.isFinite(inclusive) || exclusive === inclusive || tighter(exclusive, inclusive)))
    return { value: exclusive, key: exclusiveKey, exclusive: true };
  if (Number.isFinite(inclusive)) return { value: inclusive, key: inclusiveKey, exclusive: false };
}

function integerEndpoint({ value, exclusive }, lower) {
  // Use exact integer steps even when the bound is too large for Number to add one.
  if (lower) return exclusive ? BigInt(Math.floor(value)) + 1n : BigInt(Math.ceil(value));
  return exclusive ? BigInt(Math.ceil(value)) - 1n : BigInt(Math.floor(value));
}

export async function compareBaseline(file, contracts, protocol) {
  const { tools: before, protocol: previous } = await readBaseline(file);
  const changes = [];
  let partial = false;
  const mismatch = previous && protocol && previous !== protocol;
  const fail = message => changes.push({ status: 'fail', message });
  function compareTypes(old, now, path) {
    const allows = type => now.includes(type) || (type === 'integer' && now.includes('number'));
    if (now && (!old || old.some(t => !allows(t))))
      fail(`${path} narrowed its accepted types from ${old?.join('|') || 'any'} to ${now.join('|')}.`);
  }
  function walk(old, now, path) {
    if (old.opaque || now.opaque) partial = true;
    compareTypes(old.types, now.types, path);
    // Missing dictionary metadata in a legacy snapshot means the value type is unknown.
    if (old.valueTypes && allowsAdditionalKey(old)) compareTypes(old.valueTypes, now.valueTypes, path + '[*]');
    if (now.choices) {
      const allowed = new Set(now.choices);
      for (const value of now[legacyChoices] ?? []) allowed.add(value);
      if (!old.choices || old.choices.some(v => !allowed.has(v))) fail(`${path} restricts allowed values.`);
    }
    for (const key of now.required ?? []) {
      if (!old.required?.includes(key)) fail(`${path}.${key} is now required.`);
    }
    if (now.closed && !old.closed) fail(`${path} now rejects additional properties.`);
    if (now.uniqueItems === true && old.uniqueItems !== true &&
        !(Number.isFinite(old.maxItems) && old.maxItems <= 1)) fail(`${path} now requires unique items.`);
    // Bounds on a newly accepted scalar type cannot exclude an old input.
    const integerOnly = old.types?.includes('integer') && !old.types.includes('number');
    const acceptsNumbers = !old.types || integerOnly || old.types.includes('number');
    for (const [inclusiveKey, exclusiveKey] of acceptsNumbers ? numericBounds : []) {
      const lower = inclusiveKey === 'minimum';
      const tighter = (a, b) => lower ? a > b : a < b;
      const next = effectiveBound(now, inclusiveKey, exclusiveKey, tighter);
      if (!next) continue;
      const previous = effectiveBound(old, inclusiveKey, exclusiveKey, tighter);
      if (!previous || (integerOnly
        ? tighter(integerEndpoint(next, lower), integerEndpoint(previous, lower))
        : tighter(next.value, previous.value) || (next.value === previous.value && next.exclusive && !previous.exclusive)))
        fail(`${path} tightened ${next.key}.`);
    }
    for (const key of sizeBounds) {
      if (!own(now, key)) continue;
      if (key === 'maxItems' && old.types && !old.types.includes('array')) continue;
      if (now[key] === 0 && key.startsWith('min')) continue;
      if (key === 'minProperties' && now[key] <= new Set(old.required ?? []).size) continue;
      if (key.endsWith('Length') && old.types && !old.types.includes('string')) continue;
      if (!own(old, key) || (key.startsWith('min') ? now[key] > old[key] : now[key] < old[key]))
        fail(`${path} tightened ${key}.`);
    }
    for (const [key, value] of Object.entries(old.properties ?? {})) {
      if (!own(now.properties ?? {}, key)) fail(`${path}.${key} was removed from the input schema.`);
      else walk(value, now.properties[key], path + '.' + key);
    }
    if (now.items && old.maxItems !== 0 && now.maxItems !== 0) walk(old.items ?? {}, now.items, path + '[]');
  }
  for (const [name, old] of Object.entries(before)) {
    if (!contracts.has(name)) fail(`Tool "${name}" was removed.`);
    else walk(old, contracts.get(name), name);
  }
  if (partial) changes.push({ status: 'warn', message: 'Complex constraints detected. Review references, patterns and composition manually.' });
  if (mismatch) changes.unshift({ status: 'warn', message: 'The negotiated protocol changed. Pin the same --protocol for both runs before attributing a difference to a release.' });
  return changes;
}
