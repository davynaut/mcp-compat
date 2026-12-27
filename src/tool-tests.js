import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { Worker } from 'node:worker_threads';
import { Problem } from './bundle.js';
import { mirroredHeaders } from './http.js';

const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const keys = (v, allowed) => record(v) && Object.keys(v).every(k => allowed.includes(k));
const label = s => typeof s === 'string' && s.length <= 128 && s.trim() === s && s &&
  !/[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/.test(s);
const types = ['text', 'image', 'audio', 'resource', 'resource_link'];
const positive = n => Number.isSafeInteger(n) && n > 0 && n <= 120000;

export async function loadSuite(path) {
  let suite;
  try {
    const file = await open(path, 'r');
    try {
      const stat = await file.stat();
      if (!stat.isFile() || stat.size > 1024 * 1024) throw Error();
      suite = JSON.parse(await file.readFile('utf8'), (_, value) => {
        if (typeof value === 'number' && !Number.isFinite(value)) throw Error();
        // A rounded ID could change both the outgoing call and the expected result.
        if (Number.isInteger(value) && !Number.isSafeInteger(value)) {
          throw new Problem('Tool test integers must be within the JavaScript safe integer range. Use strings for larger IDs if the tool accepts them.');
        }
        return value;
      });
    } finally { await file.close(); }
  } catch (error) {
    if (error instanceof Problem) throw error;
    throw new Problem('Provide --tool-tests with a valid JSON file of at most 1 MiB.');
  }
  if (!keys(suite, ['version', 'tests']) || suite.version !== 1 || !Array.isArray(suite.tests) ||
      !suite.tests.length || suite.tests.length > 100) {
    throw new Problem('Expected a version 1 test suite with 1 to 100 tests.');
  }
  const seen = new Set();
  for (const [i, t] of suite.tests.entries()) {
    const prefix = 'Tool test ' + (i + 1) + '. ';
    if (!keys(t, ['name', 'tool', 'arguments', 'expect', 'allowSideEffects', 'timeoutMs', 'maxDurationMs']) ||
        !label(t.name) || !label(t.tool) || seen.has(t.name) || !record(t.arguments) ||
        ('allowSideEffects' in t && typeof t.allowSideEffects !== 'boolean') ||
        ('timeoutMs' in t && !positive(t.timeoutMs)) || ('maxDurationMs' in t && !positive(t.maxDurationMs))) {
      throw new Problem(prefix + 'Check the unique name, tool, arguments object, time limits and case keys.');
    }
    seen.add(t.name);
    const e = t.expect;
    if (!keys(e, ['text', 'textContains', 'structuredContent', 'json', 'isError', 'contentType']) ||
        !Object.keys(e).length || ('text' in e && typeof e.text !== 'string') ||
        ('textContains' in e && (typeof e.textContains !== 'string' || !e.textContains.length)) ||
        ('isError' in e && typeof e.isError !== 'boolean') ||
        ('contentType' in e && !types.includes(e.contentType))) {
      throw new Problem(prefix + 'Provide an expect object with valid assertions.');
    }
  }
  return suite.tests;
}

// Validate in a separate, time-limited worker. Only a fixed diagnostic crosses back.
function validator(remaining) {
  const worker = new Worker(join(__dirname, 'schema.cjs'), {
    env: {}, execArgv: [], resourceLimits: { maxOldGenerationSizeMb: 96, stackSizeMb: 4 }
  });
  let pending, stopped = false;
  const failed = () => {
    stopped = true;
    pending?.(new Problem('Schema validation failed or exceeded its time limit.'));
  };
  worker.on('error', failed);
  worker.on('exit', failed);
  worker.on('message', result => pending?.(null, result));
  return {
    validate(job) {
      return new Promise((resolve, reject) => {
        const ms = Math.min(3000, remaining());
        if (stopped || ms <= 0) return reject(new Problem('No time left for schema validation.'));
        const timer = setTimeout(failed, ms);
        pending = (err, message) => {
          clearTimeout(timer);
          pending = undefined;
          if (err) reject(err);
          else resolve(message);
        };
        try { worker.postMessage(job); } catch { failed(); }
      });
    },
    close: () => worker.terminate(),
  };
}

export async function validateToolSchemas({ definitions, remaining }, add) {
  if (!definitions.size) {
    add('skip', 'No tool schemas to compile.');
    return true;
  }
  const worker = validator(remaining);
  let failures = 0;
  try {
    for (const [tool, schema] of definitions) {
      let error;
      try { error = await worker.validate({ tool, schema, compileOnly: true }); }
      catch (err) {
        add('fail', 'Tool "' + tool + '": ' +
          (err instanceof Problem ? err.message : 'Could not compile schemas.'));
        return false;
      }
      if (error && ++failures <= 50) add('fail', 'Tool "' + tool + '": ' + error);
    }
    if (failures > 50) add('warn', 'Showing up to 50 schema failures.');
    if (failures) return false;
    const count = definitions.size;
    add('pass', `Compiled schemas for ${count} tool${count === 1 ? '' : 's'}. No tools called during schema validation.`);
    return true;
  } finally { await worker.close(); }
}

function validBlock(block) {
  if (!record(block)) return false;
  switch (block.type) {
    case 'text': return typeof block.text === 'string';
    case 'image':
    case 'audio': return typeof block.data === 'string' && typeof block.mimeType === 'string';
    case 'resource_link': return typeof block.uri === 'string' && typeof block.name === 'string';
    case 'resource': return typeof block.resource?.uri === 'string' &&
      (typeof block.resource.text === 'string' || typeof block.resource.blob === 'string');
    default: return false;
  }
}

async function assertResult(t, reply, schema, worker, elapsed) {
  if (reply.error) return 'tools/call failed (JSON-RPC ' + reply.error.code + ').';
  const r = reply.result, e = t.expect;
  if (r?.resultType === 'input_required') return 'Tool requires additional input. No retry was sent.';
  if (!record(r) || ('resultType' in r && r.resultType !== 'complete') ||
      ('isError' in r && typeof r.isError !== 'boolean') ||
      !Array.isArray(r.content) || !r.content.every(validBlock)) return 'Malformed tool result.';
  if ((r.isError ?? false) !== (e.isError ?? false)) {
    return r.isError ? 'Tool returned isError.' : 'Expected a tool error but the call succeeded.';
  }
  if (!r.isError && Object.hasOwn(schema, 'outputSchema')) {
    if (!Object.hasOwn(r, 'structuredContent')) return 'Missing structuredContent for the advertised output schema.';
    const error = await worker.validate({ tool: t.tool, output: true, value: r.structuredContent });
    if (error) return error;
  }
  if ('contentType' in e && !r.content.some(b => b.type === e.contentType)) return 'Missing expected content type.';
  if ('structuredContent' in e && !isDeepStrictEqual(r.structuredContent, e.structuredContent)) {
    return 'Structured content differs from the expected value.';
  }
  if ('text' in e || 'textContains' in e || 'json' in e) {
    const blocks = r.content.filter(b => b.type === 'text');
    if (!blocks.length) return 'Missing text content.';
    const text = blocks.map(b => b.text).join('\n');
    if ('text' in e && text !== e.text) return 'Text differs from the expected value.';
    if ('textContains' in e && !text.includes(e.textContains)) return 'Text is missing the expected substring.';
    if ('json' in e) {
      try {
        if (!isDeepStrictEqual(JSON.parse(text), e.json)) return 'JSON text differs from the expected value.';
      } catch { return 'Expected valid JSON in text content.'; }
    }
  }
  if (elapsed > t.maxDurationMs) return 'Call exceeded the expected ' + t.maxDurationMs + ' ms.';
  return null;
}

export function initTests(options) {
  return {
    dryRun: options.dryRun,
    cases: options.tests.map(({ name, tool }) => ({ name, tool, status: 'skip', durationMs: 0 })),
    passed: 0, failed: 0, skipped: options.tests.length, called: 0, covered: 0
  };
}

export async function testTools({ options, report, definitions, call, remaining, add }) {
  const tests = options.tests, summary = report.toolTests;
  const worker = validator(remaining);
  const compiled = new Set(), covered = new Set();
  const headers = [];
  const finish = (i, error) => {
    const c = summary.cases[i];
    c.status = error ? 'fail' : 'pass';
    if (error) c.reason = error;
    summary[error ? 'failed' : 'passed']++;
    summary.skipped--;
    add(c.status, c.name + ' [' + c.tool + '] · ' + c.durationMs + ' ms' + (error ? ' · ' + error : ''), undefined, i);
  };
  async function preflight(t, i) {
    const definition = definitions.get(t.tool);
    if (!definition) return 'Tool was not discovered.';
    const hints = definition.annotations;
    if (!t.allowSideEffects && (hints?.readOnlyHint !== true || hints.destructiveHint === true ||
        hints.openWorldHint === true)) return 'Review side effects. This case needs explicit allowSideEffects approval.';
    if (options.url && report.protocol === '2026-07-28') {
      headers[i] = mirroredHeaders(t.tool, definition.inputSchema, t.arguments);
    }
    const error = await worker.validate({
      tool: t.tool, schema: compiled.has(t.tool) ? undefined : definition, value: t.arguments,
    });
    if (!error) compiled.add(t.tool);
    return error;
  }
  try {
    // Validate the entire suite before making even the first call.
    for (const [i, t] of tests.entries()) {
      try {
        const error = await preflight(t, i);
        if (error) finish(i, error);
      } catch (err) {
        finish(i, err instanceof Problem ? err.message : 'Could not prepare the tool test.');
        break;
      }
    }
    if (options.requireAll) {
      const planned = new Set(tests.map(t => t.tool));
      summary.missingTools = report.tools?.filter(name => !planned.has(name)) ?? [];
      if (summary.missingTools.length) {
        add('fail', summary.missingTools.length + ' discovered tools have no test case.');
        return;
      }
    }
    if (summary.failed) return;
    if (options.dryRun) {
      add('pass', tests.length + ' cases validated. Dry run, no tools called.');
      return;
    }

    for (const [i, t] of tests.entries()) {
      const ms = Math.min(remaining(), t.timeoutMs ?? options.timeout);
      if (ms <= 0) {
        add('fail', 'Suite deadline reached. Remaining cases were skipped.');
        break;
      }
      const start = performance.now();
      const c = summary.cases[i];
      summary.called++;
      try {
        const reply = await call(t, ms, headers[i]);
        c.durationMs = Math.round(performance.now() - start);
        const error = await assertResult(t, reply, definitions.get(t.tool), worker, c.durationMs);
        finish(i, error);
        if (!error) {
          covered.add(t.tool);
          summary.covered = covered.size;
        }
      } catch (err) {
        c.durationMs = Math.round(performance.now() - start);
        finish(i, err instanceof Problem ? err.message : 'Tool call could not be verified.');
        // A transport failure leaves the outcome unknown. Never replay the request.
        break;
      }
    }
  } finally { await worker.close(); }
}
