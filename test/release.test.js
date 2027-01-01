import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { identify } from '../src/binary.js';
import { compareBaseline, snapshot, shape } from '../src/contracts.js';
import { httpTransport } from '../src/http.js';

const root = mkdtempSync(join(tmpdir(), 'compat-03-'));
after(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
const file = name => join(root, name);
const read = path => readFileSync(path, 'utf8');
async function invoke(args, expected = 0, env = {}) {
  let result;
  try {
    result = await promisify(execFile)(process.execPath, args, {
      timeout: 15000, windowsHide: true, env: { ...process.env, ...env }
    });
  } catch (e) { result = e; }
  assert.equal(result.code ?? 0, expected, result.stdout + result.stderr);
  assert.equal(result.stderr, '');
  return result.stdout;
}
const cli = async (args, code) => JSON.parse(await invoke(['dist/cli.cjs', ...args, '--json'], code));

test('new required field fails even though tool discovery still succeeds', async () => {
  const baseline = file('base.json');
  const check = ['check', 'examples/hello', '--run'];
  await cli([...check, '--snapshot', baseline]);
  await cli([...check, '--baseline', baseline]);
  await cli([...check, '--snapshot', baseline], 2);
  const bundle = mkdtempSync(file('changed'));
  writeFileSync(join(bundle, 'manifest.json'), read('examples/hello/manifest.json'));
  writeFileSync(join(bundle, 'server.cjs'), read('examples/hello/server.cjs').replace('properties: {}',
    "properties: { name: { type: 'string' } }, required: ['name']"));
  const next = file('next.json');
  const data = await cli(['check', bundle, '--run', '--baseline', baseline, '--snapshot', next], 1);
  assert.deepEqual(data.tools, ['hello']);
  assert.match(data.checks.at(-1).message, /hello.name is now required/);
  assert.match(data.checks.at(-1).fix, /optional/);
  assert.equal(existsSync(next), false);
});

test('deep snapshots round-trip but cannot contain data past the opaque marker', async () => {
  const path = file('deep.json');
  const tools = depth => {
    let data = { type: 'string' };
    for (let i = 1; i < depth; i++) data = { type: 'array', items: data };
    return new Map([['deep', shape({ type: 'object', properties: { data } })]]);
  };
  const atLimit = tools(32);
  writeFileSync(path, snapshot(atLimit));
  assert.deepEqual(await compareBaseline(path, atLimit), []);

  const truncated = tools(33);
  writeFileSync(path, snapshot(truncated));
  assert.deepEqual((await compareBaseline(path, truncated)).map(c => c.status), ['warn']);

  let leaf = truncated.get('deep').properties.data;
  while (leaf.items) leaf = leaf.items;
  assert.deepEqual(leaf, { opaque: true });
  leaf.items = {};
  writeFileSync(path, snapshot(truncated));
  await assert.rejects(compareBaseline(path, truncated), /Invalid baseline/);
});

test('contracts handle removed tools, nested inputs, type narrowing, enums and optional additions', async () => {
  const path = file('contracts.json');
  const tool = props => shape({ type: 'object', properties: props });
  const original = new Map([['a', tool({ x: { type: ['string', 'integer'], default: 'secret',
    enum: ['private-value', 5] }, rows: { type: 'array', items: { type: 'object', properties: { old: {} } } } })],
    ['b', tool({})], ['__proto__', tool({})]]);
  const text = snapshot(original);
  assert.doesNotMatch(text, /secret|private-value/);
  writeFileSync(path, text);
  assert.deepEqual(await compareBaseline(path, original), []);
  const after = new Map([['a', tool({ x: { type: 'integer', enum: [5] },
    rows: { type: 'array', items: { type: 'object' } }, optional: { type: 'string' } })], ['__proto__', tool({})]]);
  const messages = (await compareBaseline(path, after)).map(c => c.message).join('\n');
  assert.match(messages, /narrowed/);
  assert.match(messages, /allowed values/);
  assert.match(messages, /rows\[\].old/);
  assert.match(messages, /Tool "b"/);
  assert.doesNotMatch(messages, /optional|__proto__/);
});

test('enum and const ignore object key order but preserve values and array order', async () => {
  const path = file('choices.json');
  const tools = (size, steps) => new Map([['draw', shape({ type: 'object', properties: {
    size: { enum: [size] }, steps: { const: steps },
  } })]]);
  const size = { width: 2, height: 3 };
  const reordered = { height: 3, width: 2 };
  const original = tools(size, [size, 'private-step']);
  const text = snapshot(original);
  assert.doesNotMatch(text, /width|height|private-step/);
  writeFileSync(path, text);
  const same = tools(reordered, [reordered, 'private-step']);
  assert.deepEqual(await compareBaseline(path, same), []);
  assert.equal(snapshot(same), text);

  const changed = tools({ width: 4, height: 3 }, ['private-step', size]);
  assert.deepEqual((await compareBaseline(path, changed)).map(c => c.message), [
    'draw.size restricts allowed values.', 'draw.steps restricts allowed values.',
  ]);

  // Older snapshots hashed the original serialization of each choice.
  const legacy = JSON.parse(text);
  legacy.tools.draw.properties.size.choices = [createHash('sha256').update(JSON.stringify(size)).digest('hex')];
  writeFileSync(path, JSON.stringify(legacy));
  assert.deepEqual(await compareBaseline(path, original), []);
  const resized = tools({ width: 4, height: 3 }, [size, 'private-step']);
  assert.deepEqual(await compareBaseline(path, resized), [
    { status: 'fail', message: 'draw.size restricts allowed values.' },
  ]);
});

test('zero minLength and minItems are compatible but a numeric minimum of zero can break inputs', async () => {
  const path = file('bounds.json');
  const tools = (size, minimum) => new Map([['search', shape({ type: 'object', properties: {
    query: { type: 'string', minLength: size },
    tags: { type: 'array', minItems: size },
    offset: { type: 'integer', minimum },
  } })]]);
  writeFileSync(path, snapshot(tools()));
  assert.deepEqual(await compareBaseline(path, tools(0)), []);
  const changes = await compareBaseline(path, tools(1, 0));
  assert.deepEqual(changes.filter(c => c.status === 'fail').map(c => c.message).sort(), [
    'search.offset tightened minimum.', 'search.query tightened minLength.', 'search.tags tightened minItems.',
  ]);
});

test('dictionary value types round-trip and only report known narrowing', async () => {
  const path = file('dictionary.json');
  const tools = type => new Map([['search', shape({
    type: 'object', properties: {
      labels: { type: 'object', additionalProperties: { type } },
    },
  })]]);
  writeFileSync(path, snapshot(tools('string')));
  assert.deepEqual(await compareBaseline(path, tools('integer')), [
    { status: 'fail', message: 'search.labels[*] narrowed its accepted types from string to integer.' },
  ]);
  assert.deepEqual(await compareBaseline(path, tools('string')), []);
  assert.deepEqual(await compareBaseline(path, tools()), []);
  writeFileSync(path, snapshot(tools('integer')));
  assert.deepEqual(await compareBaseline(path, tools('number')), []);
  writeFileSync(path, snapshot(tools(['string', 'null'])));
  assert.deepEqual(await compareBaseline(path, tools(['null', 'string'])), []);
  assert.deepEqual(await compareBaseline(path, tools('string')), [
    { status: 'fail', message: 'search.labels[*] narrowed its accepted types from null|string to string.' },
  ]);

  // Older snapshots did not record the type of additional properties.
  const legacy = JSON.parse(snapshot(tools()));
  assert.deepEqual(legacy.tools.search.properties.labels, { types: ['object'] });
  writeFileSync(path, JSON.stringify(legacy));
  assert.deepEqual(await compareBaseline(path, tools('string')), []);
  legacy.tools.search.properties.labels.valueTypes = 'string';
  writeFileSync(path, JSON.stringify(legacy));
  await assert.rejects(compareBaseline(path, tools('string')), /Invalid baseline/);
});

for (const [name, limits, narrowed] of [
  ['no keys', { maxProperties: 0 }, false],
  ['only a required declared key', { maxProperties: 1, properties: { id: {} }, required: ['id'] }, false],
  ['one spare key', { maxProperties: 2, properties: { id: {} }, required: ['id'] }, true],
  ['an optional declared key', { maxProperties: 1, properties: { id: {} } }, true],
  ['a required additional key', { maxProperties: 1, required: ['id'] }, true],
]) {
  test(`dictionary narrowing with ${name} in the baseline`, async () => {
    const path = file('dictionary-limits.json');
    const tools = (type, bounds) => new Map([['search', shape({
      type: 'object', ...bounds, additionalProperties: { type },
    })]]);
    writeFileSync(path, snapshot(tools('string', limits)));
    const expected = narrowed
      ? [{ status: 'fail', message: 'search[*] narrowed its accepted types from string to integer.' }]
      : [];
    assert.deepEqual(await compareBaseline(path, tools('integer', limits)), expected);
    assert.deepEqual(await compareBaseline(path, tools('integer', { ...limits, maxProperties: 3 })), expected);
  });
}

test('old snapshots detect new uniqueness and object count restrictions in nested inputs', async () => {
  const path = file('collection-bounds-legacy.json');
  // A snapshot written before these collection bounds were supported.
  writeFileSync(path, JSON.stringify({
    format: 'mcp-compat/1', tools: { search: { types: ['object'], properties: {
      rows: { types: ['array'], items: { types: ['object'], properties: {
        tags: { types: ['array'] },
      } } },
    } } },
  }));
  const tools = (uniqueItems, minProperties, maxProperties) => new Map([['search', shape({
    type: 'object', properties: {
      rows: { type: 'array', items: { type: 'object', minProperties, maxProperties, properties: {
        tags: { type: 'array', uniqueItems },
      } } },
    },
  })]]);
  assert.deepEqual(await compareBaseline(path, tools(false, 0)), []);
  assert.deepEqual(await compareBaseline(path, tools()), []);
  assert.doesNotMatch(snapshot(tools(false, 0)), /uniqueItems/);
  assert.deepEqual(await compareBaseline(path, tools(true, 1, 3)), [
    { status: 'fail', message: 'search.rows[] tightened minProperties.' },
    { status: 'fail', message: 'search.rows[] tightened maxProperties.' },
    { status: 'fail', message: 'search.rows[].tags now requires unique items.' },
  ]);
});

test('items: false is equivalent to maxItems: 0 unless a tuple prefix is present', async () => {
  const path = file('empty-array.json');
  const tools = options => new Map([['batch', shape({ type: 'object', properties: {
    rows: { type: 'array', ...options },
  } })]]);
  const empty = tools({ items: false, maxItems: 10 });
  assert.equal(snapshot(empty), snapshot(tools({ maxItems: 0 })));
  writeFileSync(path, snapshot(empty));
  assert.deepEqual(await compareBaseline(path, tools({ items: false })), []);
  assert.deepEqual(await compareBaseline(path, tools({ items: { type: 'string' } })), []);
  assert.deepEqual(await compareBaseline(path, tools({})), []);

  writeFileSync(path, snapshot(tools({})));
  assert.deepEqual(await compareBaseline(path, empty), [
    { status: 'fail', message: 'batch.rows tightened maxItems.' },
  ]);
  const tuple = tools({ prefixItems: [{ type: 'string' }], items: false });
  assert.deepEqual((await compareBaseline(path, tuple)).map(c => c.status), ['warn']);

  writeFileSync(path, snapshot(tools({ type: 'string' })));
  assert.deepEqual(await compareBaseline(path, tools({ type: ['string', 'array'], items: false })), []);
});

test('collection bounds round-trip and allow unchanged or relaxed restrictions', async () => {
  const path = file('collection-bounds.json');
  const tools = (uniqueItems, minProperties, maxProperties) => new Map([['search', shape({
    type: 'object', properties: {
      tags: { type: 'array', uniqueItems },
      options: { type: 'object', minProperties, maxProperties },
    },
  })]]);
  const original = tools(true, 2, 4);
  const text = snapshot(original);
  const parsed = JSON.parse(text);
  assert.equal(parsed.format, 'mcp-compat/1');
  assert.deepEqual(parsed.tools.search.properties, {
    options: { types: ['object'], minProperties: 2, maxProperties: 4 },
    tags: { types: ['array'], uniqueItems: true },
  });
  writeFileSync(path, text);
  assert.deepEqual(await compareBaseline(path, original), []);
  assert.deepEqual(await compareBaseline(path, tools(false, 1, 5)), []);
  assert.deepEqual(await compareBaseline(path, tools()), []);
  assert.deepEqual(await compareBaseline(path, tools(true, 3, 3)), [
    { status: 'fail', message: 'search.options tightened minProperties.' },
    { status: 'fail', message: 'search.options tightened maxProperties.' },
  ]);
  writeFileSync(path, snapshot(tools(false, 0, 1)));
  assert.deepEqual(await compareBaseline(path, tools(true, 0, 0)), [
    { status: 'fail', message: 'search.options tightened maxProperties.' },
    { status: 'fail', message: 'search.tags now requires unique items.' },
  ]);
});

for (const [label, previous, next, message] of [
  ['itemsFalse', { type: 'array', items: { type: 'string' } }, { type: 'array', items: false }, 'hello.value tightened maxItems.'],
  ['uniqueItems', { type: 'array' }, { type: 'array', uniqueItems: true }, 'hello.value now requires unique items.'],
  ['minProperties', { type: 'object' }, { type: 'object', minProperties: 1 }, 'hello.value tightened minProperties.'],
  ['maxProperties', { type: 'object', maxProperties: 2 }, { type: 'object', maxProperties: 1 }, 'hello.value tightened maxProperties.'],
]) {
  test('CLI rejects tighter ' + label + ' and accepts relaxing it', async () => {
    const bundle = mkdtempSync(file('collection-' + label));
    const baseline = file('before-' + label + '.json');
    const after = file('after-' + label + '.json');
    writeFileSync(join(bundle, 'manifest.json'), read('examples/hello/manifest.json'));
    const server = read('examples/hello/server.cjs');
    const setField = field => writeFileSync(join(bundle, 'server.cjs'), server.replace(
      'properties: {}', 'properties: { value: ' + JSON.stringify(field) + ' }'));
    const check = ['check', bundle, '--run'];
    setField(previous);
    await cli([...check, '--snapshot', baseline]);
    setField(next);
    const data = await cli([...check, '--baseline', baseline], 1);
    assert.equal(data.checks.at(-1).message, message);
    await cli([...check, '--snapshot', after]);
    setField(previous);
    await cli([...check, '--baseline', after]);
  });
}

test('scalar bounds only restrict types the baseline already accepted', async () => {
  const path = file('scalar-bounds.json');
  const tools = value => new Map([['search', shape({ type: 'object', properties: { value } })]]);
  const compare = (before, after) => {
    writeFileSync(path, snapshot(tools(before)));
    return compareBaseline(path, tools(after));
  };
  const type = ['string', 'number', 'null'];
  const numbers = { minimum: 0, exclusiveMaximum: 10 };
  const strings = { minLength: 1, maxLength: 5 };
  assert.deepEqual(await compare({ type: ['string', 'null'] }, { type, ...numbers }), []);
  assert.deepEqual(await compare({ type: 'integer' }, { type, ...strings }), []);

  // A new alternative must not hide a restriction on an existing one.
  const bounded = { type, ...numbers, ...strings };
  const failures = (...keys) => keys.map(key => ({
    status: 'fail', message: `search.value tightened ${key}.`,
  }));
  assert.deepEqual(await compare({ type: 'integer' }, bounded), failures('minimum', 'exclusiveMaximum'));
  assert.deepEqual(await compare({ type: 'string' }, bounded), failures('minLength', 'maxLength'));
  assert.deepEqual(await compare({}, { ...numbers, ...strings }),
    failures('minimum', 'exclusiveMaximum', 'minLength', 'maxLength'));
});

test('baseline bounds compare the integer values accepted by the previous schema', async () => {
  const path = file('integer-bounds.json');
  const tools = (type, minimum, maximum) => new Map([['search', shape({ type: 'object', properties: {
    offset: { type, minimum, maximum },
  } })]]);
  const tightened = [
    { status: 'fail', message: 'search.offset tightened minimum.' },
    { status: 'fail', message: 'search.offset tightened maximum.' },
  ];
  writeFileSync(path, snapshot(tools('integer', 0.5, 10.5)));
  assert.deepEqual(await compareBaseline(path, tools('integer', 1, 10)), []);
  assert.deepEqual(await compareBaseline(path, tools('number', 1, 10)), []);
  assert.deepEqual(await compareBaseline(path, tools('integer', 1.1, 9.9)), tightened);

  writeFileSync(path, snapshot(tools(['integer', 'null'], -3.5, -0.5)));
  assert.deepEqual(await compareBaseline(path, tools(['integer', 'null'], -3, -1)), []);
  for (const type of ['number', ['integer', 'number']]) {
    writeFileSync(path, snapshot(tools(type, 0.5, 10.5)));
    assert.deepEqual(await compareBaseline(path, tools(type, 1, 10)), tightened);
  }
});

test('baseline detects tighter exclusive numeric bounds and accepts relaxations', async () => {
  const path = file('exclusive-bounds.json');
  const tools = bounds => new Map([['search', shape({ type: 'object', properties: {
    offset: { type: 'number', ...bounds },
  } })]]);
  const tightened = (...keys) => keys.map(key => ({
    status: 'fail', message: `search.offset tightened ${key}.`,
  }));

  // This snapshot has the same fields as one written by an older release.
  writeFileSync(path, snapshot(tools({ minimum: 0, maximum: 10 })));
  const exclusive = tools({ exclusiveMinimum: 0, exclusiveMaximum: 10 });
  assert.deepEqual(await compareBaseline(path, exclusive), tightened('exclusiveMinimum', 'exclusiveMaximum'));
  assert.deepEqual(await compareBaseline(path, tools({ exclusiveMinimum: -1, exclusiveMaximum: 11 })), []);

  const exclusiveSnapshot = snapshot(exclusive);
  assert.deepEqual(JSON.parse(exclusiveSnapshot).tools.search.properties.offset, {
    types: ['number'], exclusiveMinimum: 0, exclusiveMaximum: 10,
  });
  writeFileSync(path, exclusiveSnapshot);
  assert.deepEqual(await compareBaseline(path, tools({ minimum: 0.1, maximum: 9.9 })),
    tightened('minimum', 'maximum'));
  assert.deepEqual(await compareBaseline(path, tools({ minimum: 0, maximum: 10 })), []);
  assert.deepEqual(await compareBaseline(path, tools({})), []);

  writeFileSync(path, snapshot(tools({})));
  assert.deepEqual(await compareBaseline(path, exclusive), tightened('exclusiveMinimum', 'exclusiveMaximum'));
});

test('baseline compares the effective numeric bounds of each integer schema', async () => {
  const path = file('effective-integer-bounds.json');
  const tools = bounds => new Map([['search', shape({ type: 'object', properties: {
    offset: { type: ['integer', 'null'], ...bounds },
  } })]]);
  writeFileSync(path, snapshot(tools({
    minimum: -3, exclusiveMinimum: -4, maximum: 10, exclusiveMaximum: 10,
  })));
  assert.deepEqual(await compareBaseline(path, tools({ exclusiveMinimum: -3.5, maximum: 9.5 })), []);
  assert.deepEqual(await compareBaseline(path, tools({ minimum: -4, exclusiveMaximum: 10.5 })), []);
  assert.deepEqual(await compareBaseline(path, tools({
    minimum: -4, exclusiveMinimum: -3, maximum: 8.5, exclusiveMaximum: 9.5,
  })), [
    { status: 'fail', message: 'search.offset tightened exclusiveMinimum.' },
    { status: 'fail', message: 'search.offset tightened maximum.' },
  ]);

  const large = 2 ** 54;
  writeFileSync(path, snapshot(tools({ minimum: -large, maximum: large })));
  assert.deepEqual(await compareBaseline(path, tools({ exclusiveMinimum: -large, exclusiveMaximum: large })), [
    { status: 'fail', message: 'search.offset tightened exclusiveMinimum.' },
    { status: 'fail', message: 'search.offset tightened exclusiveMaximum.' },
  ]);
});

test('malformed, missing and static baselines do not silently pass', async () => {
  const path = file('bad.json');
  writeFileSync(path, '{"format":"mcp-compat/1","tools":{"test":[]}}');
  await assert.rejects(compareBaseline(path, new Map()), /Invalid baseline/);
  await cli(['check', 'examples/hello', '--baseline', path], 2);
  await cli(['check', 'examples/hello', '--run', '--baseline', file('missing')], 1);
});

function elf() {
  const data = Buffer.alloc(64);
  data.writeUInt32BE(0x7f454c46);
  data[4] = 2;
  data[5] = 1;
  data.writeUInt16LE(62, 18);
  return data;
}

test('binary inspection recognizes native and universal launchers without executing them', () => {
  assert.equal(identify(elf()).os, 'linux');
  const data = Buffer.alloc(128);
  data.writeUInt16LE(0x5a4d);
  data.writeUInt32LE(64, 60);
  data.writeUInt32LE(0x4550, 64);
  data.writeUInt16LE(0xaa64, 68);
  assert.deepEqual(identify(data), { format: 'PE', os: 'win32', arch: ['arm64'] });
  data.writeUInt32LE(0xffffffff, 60);
  assert.equal(identify(data), undefined);
  data.writeUInt32LE(0xfeedfacf);
  data.writeUInt32LE(0x100000c, 4);
  assert.deepEqual(identify(data).arch, ['arm64']);
  data.writeUInt32BE(0xcafebabe);
  data.writeUInt32BE(2, 4);
  data.writeUInt32BE(0x1000007, 8);
  data.writeUInt32BE(0x100000c, 28);
  assert.deepEqual(identify(data).arch, ['x64', 'arm64']);
  assert.equal(identify(Buffer.from('#!/bin/sh\n')), undefined);
});

test('wrong CPU and wrong OS produce diagnostics and a failing badge', async () => {
  const path = mkdtempSync(file('native'));
  const manifest = JSON.parse(read('examples/hello/manifest.json'));
  manifest.server = { type: 'binary', entry_point: 'start', mcp_config: { command: '${__dirname}/start' } };
  manifest.compatibility = { platforms: ['linux', 'darwin'] };
  writeFileSync(join(path, 'manifest.json'), JSON.stringify(manifest));
  writeFileSync(join(path, 'start'), elf(), { mode: 0o755 });
  const out = file('native.svg');
  const report = await cli(['check', path, '--arch', 'arm64', '--badge', out], 1);
  const failures = report.checks.filter(c => c.stage === 'binary' && c.status === 'fail');
  assert.equal(failures.length, 2);
  assert.match(failures[0].message, /Expected native arm64/);
  assert.match(failures[1].message, /OS does not match/);
  assert.match(failures[1].fix, /platform_overrides/);
  assert.match(read(out), /MCP package failed/);
  await cli(['check', path, '--arch', 'typo'], 2);
});

test('Action emits escaped file annotations, supports opt-out and protects existing badge files', async () => {
  const path = mkdtempSync(file('a,b%'));
  const manifest = JSON.parse(read('examples/hello/manifest.json'));
  manifest.server.entry_point = 'file%0A::error::spoof';
  writeFileSync(join(path, 'manifest.json'), JSON.stringify(manifest));
  const env = { INPUT_BUNDLE: path, INPUT_RUN: 'false', GITHUB_WORKSPACE: root, GITHUB_STEP_SUMMARY: '', GITHUB_OUTPUT: '' };
  const out = await invoke(['action.cjs'], 1, env);
  assert.match(out, /^::error title=MCP Compat · files,file=a%2Cb%25.*manifest.json::.*%250A/m);
  assert.doesNotMatch(await invoke(['action.cjs'], 1, { ...env, INPUT_ANNOTATIONS: 'false' }), /^::error/m);
  const badge = file('good.svg');
  await cli(['check', 'examples/hello', '--run', '--badge', badge]);
  const original = read(badge);
  assert.match(original, process.platform === 'win32' ? /review/ : /passed/);
  await cli(['check', 'examples/hello', '--badge', badge], 2);
  assert.equal(read(badge), original);
});

test('output write failures preserve the completed check report', async () => {
  const junit = file('occupied.xml');
  writeFileSync(junit, 'keep-junit');
  const failed = await cli(['check', 'examples/hello', '--run', '--require-tool', 'missing', '--junit', junit], 2);
  assert.equal(failed.report.ok, false);
  assert.equal(failed.report.tools.includes('hello'), true);
  assert.match(failed.report.checks.at(-1).message, /Missing required tool/);
  assert.equal(read(junit), 'keep-junit');

  const badge = file('occupied.svg');
  writeFileSync(badge, 'keep-badge');
  const passed = await cli(['check', 'examples/hello', '--run', '--badge', badge], 2);
  assert.equal(passed.report.ok, true);
  assert.equal(passed.report.tools[0], 'hello');
  assert.equal(read(badge), 'keep-badge');

  const snapshot = file('occupied.json');
  writeFileSync(snapshot, 'keep-snapshot');
  const snap = await cli(['check', 'examples/hello', '--run', '--snapshot', snapshot], 2);
  assert.equal(snap.report.ok, true);
  assert.equal(snap.report.tools[0], 'hello');
  assert.equal(read(snapshot), 'keep-snapshot');
});

async function local(t, handler) {
  const server = createServer(async (req, res) => {
    let text = '';
    for await (const part of req) text += part;
    handler(req, res, text && JSON.parse(text));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  return 'http://127.0.0.1:' + server.address().port + '/mcp';
}

test('Streamable HTTP handles fragmented SSE, notifications and paginated discovery', async t => {
  const steps = [];
  const url = await local(t, (req, res, msg) => {
    steps.push(msg.method);
    assert.match(req.headers.accept, /text\/event-stream/);
    assert.equal(req.headers['mcp-method'], msg.method);
    assert.equal(req.headers['mcp-protocol-version'], '2026-07-28');
    const result = msg.method === 'server/discover' ? { supportedVersions: ['2026-07-28'], capabilities: { tools: {} } }
      : { tools: [{ name: msg.params.cursor ?? 'first', inputSchema: { type: 'object' } }],
        nextCursor: msg.params.cursor ? undefined : 'second' };
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    res.write(': heartbeat\r\n\r\ndata: {"jsonrpc":"2.0","method":"notifications/progress"}\r\n\r\nda');
    res.write('ta: ' + JSON.stringify({ jsonrpc: '2.0', id: msg.id, result }) + '\r\n\r\n');
  });
  const result = await cli(['http', url, '--require-tool', 'second', '--snapshot', file('http.json')]);
  assert.deepEqual(result.tools, ['first', 'second']);
  assert.ok(!result.checks.some(c => c.status === 'warn'));
  assert.deepEqual(steps, ['server/discover', 'tools/list', 'tools/list']);
});

test('validate-schemas checks every HTTP discovery page without tool calls', async t => {
  const steps = [];
  let type = 'invalid';
  const url = await local(t, (_req, res, msg) => {
    steps.push(msg.method);
    const result = msg.method === 'server/discover'
      ? { supportedVersions: ['2026-07-28'], capabilities: { tools: {} } }
      : msg.params.cursor ? { tools: [{ name: 'second', inputSchema: {
        type: 'object', properties: { value: { type } },
      } }] } : { tools: [{ name: 'first', inputSchema: { type: 'object' } }], nextCursor: 'second' };
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result }));
  });
  const bad = await cli(['http', url, '--validate-schemas'], 1);
  assert.match(bad.checks.at(-1).message, /second.*input schema/);
  const env = { INPUT_ENDPOINT: url, INPUT_BUNDLE: '', 'INPUT_VALIDATE-SCHEMAS': 'true',
    GITHUB_STEP_SUMMARY: '', GITHUB_OUTPUT: '' };
  assert.match(await invoke(['action.cjs'], 1, env), /second.*input schema/);
  type = 'number';
  const good = await cli(['http', url, '--validate-schemas']);
  assert.equal(good.ok, true);
  assert.deepEqual(good.tools, ['first', 'second']);
  assert.match(await invoke(['action.cjs'], 0, env), /No tools called during schema validation/);
  const discovery = ['server/discover', 'tools/list', 'tools/list'];
  assert.deepEqual(steps, Array(4).fill(discovery).flat());
});

test('HTTP discovery accepts CR-only SSE events without waiting for EOF', async t => {
  const url = await local(t, (_req, res, msg) => {
    const result = msg.method === 'server/discover' ? { supportedVersions: ['2026-07-28'], capabilities: { tools: {} } }
      : { tools: [{ name: 'ping', inputSchema: { type: 'object' } }] };
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write(': heartbeat\r\rdata: {"jsonrpc":"2.0",\rdata: "id":' + msg.id + ',"result":' + JSON.stringify(result) + '}\r\r');
  });
  const report = await cli(['http', url, '--protocol', 'modern', '--require-tool', 'ping', '--timeout', '3000']);
  assert.deepEqual(report.tools, ['ping']);
  assert.ok(!report.checks.some(c => c.status === 'warn'));
});

test('a CRLF split between chunks is one SSE line ending', async t => {
  async function* chunks() {
    yield Buffer.from('data: {"jsonrpc":"2.0",\r');
    yield Buffer.from('\ndata: "id":1,"result":{}}\r\n\r\n');
  }
  t.mock.method(globalThis, 'fetch', () => new Response(chunks(), { headers: { 'Content-Type': 'text/event-stream' } }));
  const rpc = httpTransport('http://127.0.0.1/', 'modern', assert.fail);
  const reply = await rpc.request('tools/list', {}, 3000);
  assert.deepEqual(reply.result, {});
});

test('explicit modern HTTP calls mirror annotated inputs and verify a real SSE result', async t => {
  const path = file('http-suite.json');
  const tests = [{ name: 'Echo', tool: 'echo', arguments: { message: 'hello ☁' }, expect: { text: 'hello ☁' } }];
  writeFileSync(path, JSON.stringify({ version: 1, tests }));
  const calls = [];
  const url = await local(t, (req, res, msg) => {
    const result = msg.method === 'server/discover' ? { supportedVersions: ['2026-07-28'], capabilities: { tools: {} } }
      : msg.method === 'tools/list' ? { tools: [{ name: 'echo', annotations: { readOnlyHint: true, openWorldHint: false },
        inputSchema: { type: 'object', properties: { message: { type: 'string', 'x-mcp-header': 'Msg' } } } }] }
      : { content: [{ type: 'text', text: msg.params.arguments.message }] };
    if (msg.method === 'tools/call') {
      calls.push(msg.params.name);
      assert.equal(req.headers['mcp-name'], 'echo');
      assert.equal(req.headers['mcp-param-msg'], '=?base64?' + Buffer.from('hello ☁').toString('base64') + '?=');
      assert.equal(msg.params._meta['io.modelcontextprotocol/protocolVersion'], '2026-07-28');
    }
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.end('data: ' + JSON.stringify({ jsonrpc: '2.0', id: msg.id, result }) + '\n\n');
  });
  const result = await cli(['http', url, '--tool-tests', path]);
  assert.deepEqual(calls, ['echo']);
  assert.equal(result.toolTests.passed, 1);
  assert.doesNotMatch(JSON.stringify(result), /hello ☁/);
  await cli(['http', url, '--fix'], 2);
});

test('HTTP initialize fallback propagates session and protocol and closes the session', async t => {
  const calls = [];
  const url = await local(t, (req, res, msg) => {
    calls.push(msg.method || req.method);
    if (msg.method === 'server/discover') return res.writeHead(400).end();
    if (msg.method === 'initialize') res.setHeader('Mcp-Session-Id', 'test-session');
    else {
      assert.equal(req.headers['mcp-session-id'], 'test-session');
      assert.equal(req.headers['mcp-protocol-version'], '2025-11-25');
    }
    if (req.method === 'DELETE') return res.writeHead(204).end();
    if (!msg.id) return res.writeHead(202).end();
    const result = msg.method === 'initialize' ? { serverInfo: { name: 'demo', version: '1' },
      capabilities: { tools: {} }, protocolVersion: '2025-11-25' } : { tools: [] };
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result }));
  });
  const out = await invoke(['action.cjs'], 0, { INPUT_ENDPOINT: url, INPUT_BUNDLE: '', GITHUB_STEP_SUMMARY: '', GITHUB_OUTPUT: '' });
  assert.doesNotMatch(out, /test-session|127.0.0.1/);
  assert.deepEqual(calls, ['server/discover', 'initialize', 'notifications/initialized', 'tools/list', 'DELETE']);
});

test('HTTP rejects redirects, invalid IDs, leaked URL values and stalled responses', async t => {
  for (const url of ['http://example.com/mcp', 'https://user:secret@example.com', 'https://example.com/mcp?token=secret']) {
    const error = await cli(['http', url], 2);
    assert.doesNotMatch(error.error, /secret/);
  }
  const url = await local(t, (req, res) => {
    if (req.url.endsWith('redirect')) return res.writeHead(302, { location: '/secret' }).end();
    if (req.url.endsWith('wrong')) return res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"jsonrpc":"2.0","id":999,"result":{}}');
    if (req.url.endsWith('slow')) return;
    res.writeHead(401).end('private');
  });
  for (const [path, matches] of [['redirect', /302/], ['wrong', /mismatched/], ['slow', /Timed out/], ['secret', /401/]]) {
    const result = await cli(['http', url + '/' + path, '--protocol', 'modern', '--timeout', '500'], 1);
    assert.match(result.checks.at(-1).message, matches);
    assert.doesNotMatch(JSON.stringify(result), /secret|private/);
  }
});

test('HTTP 501 fallback recovers unterminated SSE responses and warns once per run', async t => {
  const url = await local(t, (req, res, msg) => {
    if (msg.method === 'server/discover') return res.writeHead(501).end();
    if (!msg.id) return res.writeHead(202).end();
    const result = msg.method === 'initialize'
      ? { serverInfo: { name: 'eof-demo', version: '1' }, capabilities: { tools: {} }, protocolVersion: '2025-11-25' }
      : { tools: [{ name: 'ping', inputSchema: { type: 'object' } }] };
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.end('data: ' + JSON.stringify({ jsonrpc: '2.0', id: msg.id, result }) + '\n');
  });
  const badge = file('eof.svg');
  const ok = await cli(['http', url, '--require-tool', 'ping', '--badge', badge]);
  assert.equal(ok.ok, true);
  assert.equal(ok.protocol, '2025-11-25');
  assert.deepEqual(ok.tools, ['ping']);
  const warnings = ok.checks.filter(c => c.status === 'warn');
  assert.equal(warnings.length, 1);
  assert.match(warnings[0].message, /SSE.*blank line/);
  assert.match(read(badge), /review/);

  const out = await invoke(['action.cjs'], 0, {
    INPUT_ENDPOINT: url, INPUT_BUNDLE: '', INPUT_ANNOTATIONS: 'true', GITHUB_STEP_SUMMARY: '', GITHUB_OUTPUT: ''
  });
  assert.equal(out.match(/^::warning .*SSE.*blank line/gm)?.length, 1);
});

test('HTTP SSE still fails when the final event is only a notification', async t => {
  const badUrl = await local(t, (_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.end('data: {"jsonrpc":"2.0","method":"notifications/progress"}\n');
  });
  const fail = await cli(['http', badUrl, '--protocol', 'modern'], 1);
  assert.ok(!fail.checks.some(c => c.status === 'warn'));
  assert.match(fail.checks.at(-1).message, /Event stream ended without the matching RPC response/);
});

test('array uniqueness is redundant when the old maxItems is at most one', async () => {
  const path = file('unique-redundant.json');
  const tools = (maxItems, uniqueItems) => new Map([['hello', shape({ type: 'object', properties: {
    values: { type: 'array', maxItems, uniqueItems },
  } })]]);
  for (const limit of [0, 1]) {
    writeFileSync(path, snapshot(tools(limit)));
    assert.deepEqual(await compareBaseline(path, tools(limit, true)), []);
  }
  for (const limit of [2, undefined]) {
    writeFileSync(path, snapshot(tools(limit)));
    assert.deepEqual(await compareBaseline(path, tools(limit, true)), [
      { status: 'fail', message: 'hello.values now requires unique items.' },
    ]);
  }
});

test('an old required property count already implies minProperties', async () => {
  const path = file('properties-redundant.json');
  const tools = (required, minProperties) => new Map([['hello', shape({ type: 'object', properties: {
    value: { type: 'object', required, minProperties, properties: { a: {}, b: {}, c: {} } },
  } })]]);
  writeFileSync(path, snapshot(tools(['a'])));
  assert.deepEqual(await compareBaseline(path, tools(['a'], 1)), []);
  writeFileSync(path, snapshot(tools(['a', 'b'])));
  assert.deepEqual(await compareBaseline(path, tools(['a', 'b'], 2)), []);
  assert.deepEqual(await compareBaseline(path, tools(['a', 'b'], 3)), [
    { status: 'fail', message: 'hello.value tightened minProperties.' },
  ]);
  const legacy = JSON.parse(snapshot(tools(['a'])));
  legacy.tools.hello.properties.value.required = ['a', 'a'];
  writeFileSync(path, JSON.stringify(legacy));
  assert.deepEqual(await compareBaseline(path, tools(['a'], 2)), [
    { status: 'fail', message: 'hello.value tightened minProperties.' },
  ]);
  writeFileSync(path, snapshot(tools([])));
  assert.deepEqual(await compareBaseline(path, tools([], 1)), [
    { status: 'fail', message: 'hello.value tightened minProperties.' },
  ]);
});
