import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const root = mkdtempSync(join(tmpdir(), 'tool tests '));
after(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
const read = path => readFileSync(path, 'utf8');
const hello = read('examples/hello/server.cjs');
const greeting = { name: 'Hello "you" <&>', tool: 'hello', arguments: {}, expect: { text: 'Hello!' } };
function fixture(server = hello) {
  const folder = mkdtempSync(join(root, 'bundle-'));
  writeFileSync(join(folder, 'manifest.json'), read('examples/hello/manifest.json'));
  writeFileSync(join(folder, 'server.cjs'), server.replace('if (current || initialized) {',
    "if (method === 'tools/call') require('node:fs').appendFileSync('calls', 'x'); if (current || initialized) {"));
  return folder;
}
function run(folder, tests, flags = [], status = 0) {
  const args = ['dist/cli.cjs', 'check', folder, '--run', '--json', ...flags];
  if (tests) {
    const path = join(folder, 'suite.json');
    writeFileSync(path, JSON.stringify({ version: 1, tests }));
    args.push('--tool-tests', path);
  }
  const result = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: 20000, windowsHide: true });
  assert.ifError(result.error);
  assert.equal(result.status, status, result.stdout + result.stderr);
  assert.equal(result.stderr, '');
  return JSON.parse(result.stdout);
}

test('discovery and dry runs make zero calls, full coverage executes exactly the specified cases', () => {
  const folder = fixture();
  assert.equal(run(folder).toolTests, undefined);
  const dry = run(folder, [greeting], ['--dry-run']).toolTests;
  assert.equal('missingTools' in dry, false);
  assert.equal(dry.skipped, 1);
  assert.equal(dry.called, 0);
  assert.equal(existsSync(join(folder, 'calls')), false);
  const html = join(folder, 'report.html');
  const suite = run(folder, [greeting, { ...greeting, name: 'Second' }], ['--protocol', 'legacy', '--require-all-tools', '--report', html]).toolTests;
  assert.equal(suite.passed, 2);
  assert.deepEqual(suite.missingTools, []);
  assert.equal(suite.covered, 1);
  assert.doesNotMatch(read(html), /Tools without tests/);
  assert.equal(read(join(folder, 'calls')), 'xx');
});

test('validate-schemas compiles untested input and output schemas without sample calls', () => {
  const second = { name: 'other', inputSchema: { type: 'object', properties: {
    name: { type: 'strng', description: 'private-schema-marker' },
  }, required: ['name'] } };
  const server = schema => hello.replace('tools: [tool]', 'tools: [tool, ' + JSON.stringify(schema) + ']');
  const bad = fixture(server(second));
  const ordinary = join(bad, 'ordinary.json');
  assert.equal(run(bad, null, ['--snapshot', ordinary]).ok, true);
  assert.equal(existsSync(ordinary), true);
  const blocked = join(bad, 'blocked.json');
  const report = run(bad, [greeting], ['--validate-schemas', '--snapshot', blocked], 1);
  assert.match(report.checks.at(-1).message, /other.*input schema/);
  assert.doesNotMatch(JSON.stringify(report), /strng|private-schema-marker/);
  assert.equal(report.toolTests.called, 0);
  assert.equal(existsSync(blocked), false);
  assert.equal(existsSync(join(bad, 'calls')), false);

  second.inputSchema.properties.name.type = 'string';
  second.outputSchema = { type: 'object', properties: { result: { type: 'bogus' } } };
  const badOutput = fixture(server(second));
  const failed = run(badOutput, null, ['--validate-schemas'], 1);
  assert.match(failed.checks.at(-1).message, /other.*output schema/);
  assert.doesNotMatch(JSON.stringify(failed), /bogus/);
  assert.equal(existsSync(join(badOutput, 'calls')), false);

  second.outputSchema.properties.result.type = 'string';
  const good = fixture(server(second));
  const snapshot = join(good, 'checked.json');
  const result = run(good, null, ['--validate-schemas', '--snapshot', snapshot]);
  assert.equal(result.ok, true);
  assert.deepEqual(result.tools, ['hello', 'other']);
  assert.match(result.checks.at(-1).message, /Compiled schemas for 2 tools\./);
  assert.equal(existsSync(snapshot), true);
  assert.equal(existsSync(join(good, 'calls')), false);
  const staticResult = spawnSync(process.execPath, ['dist/cli.cjs', 'check', good, '--json', '--validate-schemas'],
    { encoding: 'utf8', timeout: 20000, windowsHide: true });
  assert.equal(staticResult.status, 2, staticResult.stdout + staticResult.stderr);
});

test('validate-schemas reports its call-free stage when tool tests also run', () => {
  const folder = fixture();
  const report = run(folder, [greeting], ['--validate-schemas']);
  assert.equal(report.ok, true);
  assert.equal(report.toolTests.called, 1);
  assert.equal(report.toolTests.passed, 1);
  assert.equal(read(join(folder, 'calls')), 'x');
  assert.ok(report.checks.some(c => c.status === 'pass' &&
    /Compiled schemas for 1 tool\. No tools called during schema validation\.$/.test(c.message)),
    JSON.stringify(report.checks));
});

test('validate-schemas identifies a named tool with an invalid root input schema', () => {
  for (const inputSchema of [null, { type: 'strng', description: 'private-root-marker' }]) {
    const bad = { name: 'bad-root', inputSchema };
    const folder = fixture(hello.replace('tools: [tool]', 'tools: [tool, ' + JSON.stringify(bad) + ']'));
    const ordinary = run(folder, null, [], 1);
    assert.equal(ordinary.checks.at(-1).message, 'Each tool needs a name and object inputSchema.');
    const checked = run(folder, null, ['--validate-schemas'], 1);
    assert.equal(checked.checks.at(-1).message, 'Tool "bad-root": Invalid or unsupported input schema.');
    assert.doesNotMatch(JSON.stringify(checked), /strng|private-root-marker/);
    assert.equal(existsSync(join(folder, 'calls')), false);
  }
});

test('invalid arguments or missing tools anywhere in the plan block every call', () => {
  const folder = fixture(hello.replace('properties: {}', 'properties: {}, additionalProperties: false'));
  const bad = { ...greeting, name: 'Invalid', arguments: { private: 'test-private-input' } };
  const report = run(folder, [greeting, bad], [], 1);
  assert.equal(report.toolTests.skipped, 1);
  assert.match(report.toolTests.cases[1].reason, /input schema/);
  assert.doesNotMatch(JSON.stringify(report), /test-private-input/);
  run(folder, [greeting, { ...greeting, name: 'Missing', tool: 'missing' }], [], 1);
  run(folder, [greeting, greeting], [], 2);
  run(folder, [{ ...greeting, expect: {} }], [], 2);
  run(folder, [{ ...greeting, allowSideEffect: true }], [], 2);
  run(folder, [greeting], ['--fix', '--dry-run'], 2);
  assert.equal(existsSync(join(folder, 'calls')), false);
});

test('unsafe integers in arguments and expectations block the entire suite before any call', () => {
  const folder = fixture(hello.replace('Hello!', '9007199254740992'));
  const first = { ...greeting, expect: { text: '9007199254740992' } };
  const path = join(folder, 'large.json');
  for (const fields of [
    { arguments: { rows: [{ id: 'large' }] } },
    { expect: { json: 'large' } },
    { expect: { structuredContent: { id: 'large' } } },
  ]) {
    const tests = [first, { ...first, name: 'Large ID', ...fields }];
    // Write the literal directly so the fixture itself never rounds the ID.
    writeFileSync(path, JSON.stringify({ version: 1, tests }).replace('"large"', '9007199254740993'));
    const report = run(folder, null, ['--tool-tests', path], 2);
    assert.match(report.error, /safe integer range/);
    assert.doesNotMatch(report.error, /900719925474099/);
  }
  assert.equal(existsSync(join(folder, 'calls')), false);

  const args = { min: Number.MIN_SAFE_INTEGER, max: Number.MAX_SAFE_INTEGER, ratio: 0.25, id: '9007199254740993' };
  const valid = { ...first, arguments: args };
  assert.equal(run(folder, [valid]).toolTests.passed, 1);
});

test('both Draft-07 schema URLs validate tool arguments offline', () => {
  for (const scheme of ['http', 'https']) {
    const schema = { $schema: scheme + '://json-schema.org/draft-07/schema#', type: 'object',
      properties: { count: { type: 'integer' } }, required: ['count'] };
    const folder = fixture(hello.replace("{ type: 'object', properties: {} }", JSON.stringify(schema)));
    const valid = { ...greeting, arguments: { count: 1 } };
    assert.equal(run(folder, [valid], ['--dry-run']).toolTests.failed, 0);
    const bad = run(folder, [greeting], ['--dry-run'], 1);
    assert.match(bad.toolTests.cases[0].reason, /input schema \(required\)/);
    assert.equal(existsSync(join(folder, 'calls')), false);
  }
});

test('missing coverage lists unplanned tools in JSON and HTML, blocks calls and shows up in JUnit', () => {
  const folder = fixture(hello.replace('tools: [tool]', "tools: [tool, {...tool, name: 'other<&>'}]"));
  const xml = join(folder, 'check.xml'), html = join(folder, 'report.html');
  const result = run(folder, [greeting], ['--require-all-tools', '--junit', xml, '--report', html], 1);
  assert.deepEqual(result.toolTests.missingTools, ['other<&>']);
  assert.equal(result.toolTests.called, 0);
  assert.match(read(xml), /failures="1" skipped="1"/);
  const report = read(html);
  assert.match(report, /<h2>Tools without tests<\/h2>\s*<ul><li>other&lt;&amp;&gt;<\/li><\/ul>/);
  assert.doesNotMatch(report, /other<&>/);
  const dry = run(folder, [greeting], ['--require-all-tools', '--dry-run'], 1);
  assert.deepEqual(dry.toolTests.missingTools, ['other<&>']);
  assert.equal(dry.toolTests.skipped, 1);
  assert.equal(existsSync(join(folder, 'calls')), false);
});

test('unannotated, destructive or external tools require per-case opt-in', () => {
  for (const server of [hello.replace('readOnlyHint: true,', ''), hello.replace('destructiveHint: false', 'destructiveHint: true'),
    hello.replace('openWorldHint: false', 'openWorldHint: true')]) {
    const folder = fixture(server);
    assert.match(run(folder, [greeting], [], 1).toolTests.cases[0].reason, /allowSideEffects/);
    assert.equal(existsSync(join(folder, 'calls')), false);
    assert.equal(run(folder, [{ ...greeting, allowSideEffects: true }]).toolTests.passed, 1);
  }
});

test('a wrong answer fails even when discovery succeeds, reports escape names and omit payloads', () => {
  const folder = fixture(hello.replace('Hello!', 'private-response'));
  const xml = join(folder, 'check.xml'), html = join(folder, 'report.html');
  const report = run(folder, [{ ...greeting, expect: { text: 'private-expected' } }], ['--require-all-tools', '--junit', xml, '--report', html], 1);
  assert.deepEqual(report.tools, ['hello']);
  assert.equal(report.toolTests.failed, 1);
  assert.deepEqual(report.toolTests.missingTools, []);
  assert.equal(report.toolTests.covered, 0);
  assert.match(read(xml), /&quot;you&quot; &lt;&amp;&gt;/);
  assert.match(read(xml), /failures="1"/);
  assert.match(read(html), /0\/1 tools with passing tests/);
  assert.doesNotMatch(read(xml) + read(html) + JSON.stringify(report), /private-response|private-expected/);
  run(folder, [greeting], ['--junit', xml], 2);
});

test('output schemas and explicit JSON, structured and content checks detect incorrect results', () => {
  const server = hello.replace('annotations:', "outputSchema: { type: 'object', required: ['n'], properties: {n:{type:'integer'}} }, annotations:")
    .replace("content: [{ type: 'text', text: 'Hello!' }]", "structuredContent: {n:5}, content: [{ type: 'text', text: '{\"n\":5}' }]");
  const check = { ...greeting, expect: { structuredContent: { n: 5 }, json: { n: 5 }, contentType: 'text', textContains: '5' } };
  run(fixture(server), [check]);
  const draft07 = server.replace('outputSchema: {', "outputSchema: { $schema: 'https://json-schema.org/draft-07/schema#',");
  assert.equal(run(fixture(draft07), [check]).toolTests.passed, 1);
  const wrongType = fixture(draft07.replace('structuredContent: {n:5}', "structuredContent: {n:'5'}"));
  assert.match(run(wrongType, [check], [], 1).toolTests.cases[0].reason, /output schema \(type\)/);
  for (const [replacement, error] of [["structuredContent: {n:'5'},", /output schema/], ['', /Missing structuredContent/]]) {
    const result = run(fixture(server.replace('structuredContent: {n:5},', replacement)), [check], [], 1);
    assert.match(result.toolTests.cases[0].reason, error);
  }
  const invalid = fixture(server.replace("type:'integer'", "type:'blarg'"));
  assert.equal(run(invalid, [check], [], 1).toolTests.called, 0);
});

test('negative cases distinguish isError, malformed replies and RPC failures', () => {
  const negative = { ...greeting, expect: { isError: true } };
  const server = hello.replace("content: [{ type: 'text'", "isError: true, content: [{ type: 'text'");
  run(fixture(server), [negative]);
  run(fixture(server), [greeting], [], 1);
  run(fixture(server.replace("type: 'text'", "type: 'bogus'")), [negative], [], 1);
  const rpc = fixture(hello.replace("params.name === 'hello'", 'false'));
  assert.match(run(rpc, [negative], [], 1).toolTests.cases[0].reason, /JSON-RPC -32601/);
});

test('a timed out tool is never retried and prevents subsequent calls', () => {
  const folder = fixture(hello.replace("params.name === 'hello') return result", "params.name === 'hello') return; if (false) return result"));
  const report = run(folder, [{ ...greeting, timeoutMs: 150 }, { ...greeting, name: 'Later' }], [], 1);
  assert.match(report.toolTests.cases[0].reason, /Timed out/);
  assert.equal(report.toolTests.skipped, 1);
  assert.equal(read(join(folder, 'calls')), 'x');
});

test('Action schema validation is opt-in and blocks snapshots and calls on an invalid tool', () => {
  const folder = fixture(hello.replace('tools: [tool]', `tools: [tool, {
    name: 'untested', inputSchema: { type: 'object' },
    outputSchema: { type: 'object', properties: { value: { type: 'strng' } } }
  }]`));
  const snapshot = join(folder, 'blocked.json'), out = join(folder, 'outputs');
  function action(inputs, status) {
    const p = spawnSync(process.execPath, ['action.cjs'], {
      encoding: 'utf8', windowsHide: true, timeout: 20000,
      env: { ...process.env, INPUT_BUNDLE: folder, INPUT_RUN: 'true',
        GITHUB_STEP_SUMMARY: '', GITHUB_OUTPUT: '', ...inputs },
    });
    assert.equal(p.status, status, p.stdout + p.stderr);
    return p.stdout + p.stderr;
  }
  action({}, 0);
  action({ 'INPUT_VALIDATE-SCHEMAS': 'false' }, 0);
  assert.match(action({ 'INPUT_VALIDATE-SCHEMAS': 'yes' }, 2), /validate-schemas must be true or false/);
  const validate = { 'INPUT_VALIDATE-SCHEMAS': 'true' };
  assert.match(action({ ...validate, INPUT_RUN: 'false' }, 2), /require --run/);
  const log = action({ ...validate, 'INPUT_TOOL-TESTS': 'examples/hello.tests.json',
    INPUT_SNAPSHOT: snapshot, GITHUB_OUTPUT: out }, 1);
  assert.match(log, /untested.*output schema/);
  assert.doesNotMatch(log, /strng/);
  assert.match(read(out), /^result=fail$/m);
  assert.equal(existsSync(snapshot), false);
  assert.equal(existsSync(join(folder, 'calls')), false);
});

test('Action waits for slow modern discovery, calls the tool once and writes JUnit', () => {
  // Delay startup past the 2.5 s auto fallback used with the default timeout.
  const folder = fixture(`setTimeout(() => {\n${hello}\n}, 2700);`);
  const out = join(root, 'actions'), xml = join(root, 'action.xml'), summary = join(root, 'summary');
  const p = spawnSync(process.execPath, ['action.cjs'], { encoding: 'utf8', windowsHide: true, timeout: 20000,
    env: { ...process.env, INPUT_BUNDLE: folder, INPUT_RUN: 'true', INPUT_JUNIT: xml,
      INPUT_PROTOCOL: 'modern', 'INPUT_VALIDATE-SCHEMAS': 'true',
      'INPUT_TOOL-TESTS': 'examples/hello.tests.json', 'INPUT_REQUIRE-ALL-TOOLS': 'true',
      GITHUB_OUTPUT: out, GITHUB_STEP_SUMMARY: summary } });
  assert.equal(p.status, 0, p.stdout + p.stderr);
  assert.match(p.stdout, /No tools called during schema validation/);
  assert.match(read(out), /^protocol=2026-07-28$/m);
  assert.equal(read(join(folder, 'calls')), 'x');
  assert.match(read(out), /tests-passed=1\ntests-failed=0\ntests-skipped=0\ntools-covered=1/);
  assert.match(read(summary), /1\/1 tools with passing tests/);
  assert.match(read(summary), /No tools called during schema validation/);
  assert.match(read(xml), /tests="1" failures="0"/);
});
