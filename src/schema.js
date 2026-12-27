// Compiling a server's JSON Schema can be expensive. Only tool tests or explicit schema checks start this worker.
// No remote schema loader, custom keywords, type coercion, or schema-supplied defaults.
import { parentPort } from 'node:worker_threads';
import Ajv from 'ajv';
import Ajv2019 from 'ajv/dist/2019.js';
import Ajv2020 from 'ajv/dist/2020.js';
import formats from 'ajv-formats';

const engines = new Map();
const compiled = new Map();
const draft07 = 'http://json-schema.org/draft-07/schema#';
function compile(schema) {
  if (typeof schema === 'boolean') return () => schema;
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) throw Error();
  // Ajv registers the bundled Draft-07 meta-schema under its HTTP identifier.
  if (schema.$schema === 'https://json-schema.org/draft-07/schema#') {
    schema = { ...schema, $schema: draft07 };
  }
  const dialect = schema.$schema ?? 'https://json-schema.org/draft/2020-12/schema';
  const ctor = new Map([
    ['https://json-schema.org/draft/2020-12/schema', Ajv2020],
    ['https://json-schema.org/draft/2019-09/schema', Ajv2019],
    [draft07, Ajv],
  ]).get(dialect);
  if (!ctor) throw Error();
  if (!engines.has(ctor)) {
    const engine = new ctor({ strict: false, logger: false, ownProperties: true, addUsedSchema: false });
    formats(engine);
    engines.set(ctor, engine);
  }
  const validate = engines.get(ctor).compile(schema);
  if (validate.$async) throw Error();
  return validate;
}

parentPort.on('message', ({ tool, schema, value, output, compileOnly }) => {
  let kind = output ? 'output' : 'input';
  try {
    if (schema) {
      const input = compile(schema.inputSchema);
      kind = 'output';
      const check = Object.hasOwn(schema, 'outputSchema') ? compile(schema.outputSchema) : null;
      if (compileOnly) return parentPort.postMessage(null);
      compiled.set(tool, { input, output: check });
    }
    kind = output ? 'output' : 'input';
    const validate = compiled.get(tool)[kind];
    if (validate(value)) return parentPort.postMessage(null);
    // Never include a schema, a path containing user data, or a raw exception in diagnostics.
    const keyword = validate.errors?.[0]?.keyword;
    const reason = /^[a-zA-Z]{1,32}$/.test(keyword ?? '') ? ' (' + keyword + ')' : '';
    parentPort.postMessage('Does not match the advertised ' + kind + ' schema' + reason + '.');
  } catch {
    parentPort.postMessage('Invalid or unsupported ' + kind + ' schema.');
  }
});
