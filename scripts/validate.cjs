const fs = require('node:fs');
const assert = require('node:assert/strict');
const YAML = require('yaml');
const SwaggerParser = require('@apidevtools/swagger-parser');
const Ajv = require('ajv/dist/2020');
const addFormats = require('ajv-formats');
async function main() {
  const doc = YAML.parseDocument(fs.readFileSync('openapi.yaml', 'utf8'), { uniqueKeys: true });
  assert.equal(doc.errors.length, 0, doc.errors.map(e => e.message).join('\n'));
  const api = doc.toJS();
  await SwaggerParser.validate(structuredClone(api));
  const deref = await SwaggerParser.dereference(structuredClone(api));
  const ajv = new Ajv({ allErrors: true, strict: false, validateFormats: true });
  addFormats(ajv);
  ajv.addFormat('int64', { type: 'number', validate: Number.isInteger });
  const validateValue = (schema, value, label) => {
    const validate = ajv.compile(schema);
    assert(validate(value), `${label}: ${ajv.errorsText(validate.errors)}`);
  };
  let examples = 0;
  function visit(node, path = '#') {
    if (!node || typeof node !== 'object') return;
    if (node.schema) {
      if (Object.hasOwn(node, 'example')) { validateValue(node.schema, node.example, path); examples++; }
      for (const [name, ex] of Object.entries(node.examples || {})) {
        validateValue(node.schema, ex.value, `${path}/${name}`); examples++;
      }
    }
    if (node.type && Object.hasOwn(node, 'example')) {
      validateValue(node, node.example, path); examples++;
    }
    for (const [key, value] of Object.entries(node)) visit(value, `${path}/${key}`);
  }
  visit(deref);
  const operations = [];
  for (const [path, item] of Object.entries(api.paths)) for (const method of ['get', 'post', 'put', 'delete']) {
    const op = item[method]; if (!op) continue;
    operations.push(op);
    assert(op.summary && op.description && op.tags?.length, `${method} ${path}: metadata`);
    assert(op.responses['401'], `${method} ${path}: 401`);
    if (path.includes('{id}')) assert(op.responses['400'], `${method} ${path}: 400`);
    if (op.responses['201']) assert(op.responses['201'].headers.Location.schema.example.startsWith('/v1/'));
    if (method === 'delete') assert(!op.responses['204'].content);
  }
  assert.equal(operations.length, 14);
  assert.equal(new Set(operations.map(o => o.operationId)).size, 14);
  const schemas = deref.components.schemas;
  for (const name of ['BookInput', 'ReaderInput', 'LoanCreateRequest']) {
    const schema = schemas[name];
    assert.equal(schema.additionalProperties, false);
    const valid = Object.fromEntries(Object.entries(schema.properties).map(([key, value]) => [key, value.example]));
    validateValue(schema, valid, name);
    const validate = ajv.compile(schema);
    for (const field of schema.required) {
      const missing = { ...valid }; delete missing[field];
      assert.equal(validate(missing), false, `${name}: missing ${field}`);
    }
    for (const field of ['id', 'available_copies', 'registered_at', 'loaned_at', 'returned_at', 'unknown'])
      assert.equal(validate({ ...valid, [field]: 1 }), false, `${name}: forbidden ${field}`);
  }
  const loan = deref.paths['/loans'].post.responses['201'].content['application/json'].examples.created_loan.value;
  validateValue(schemas.Loan, { ...loan, returned_at: null }, 'nullable returned_at');
  assert.equal(ajv.compile(schemas.Loan)({ ...loan, book_id: 0 }), false);
  assert.equal(ajv.compile(schemas.LoanCreateRequest)({ book_id: 1, reader_id: 10, due_date: 'not-a-date' }), false);
  for (const [name, bad] of [['Page', 0], ['Limit', 101], ['SortOrder', 'sideways']])
    assert.equal(ajv.compile(deref.components.parameters[name].schema)(bad), false, name);
  const key = api.paths['/loans'].post.parameters.find(p => p.name === 'Idempotency-Key');
  assert(key.required && key.schema.format === 'uuid');
  assert.equal(ajv.compile(key.schema)('not-a-uuid'), false);
  for (const code of ['INVALID_REQUEST', 'NOT_FOUND', 'VALIDATION_ERROR', 'CONFLICT', 'BUSINESS_RULE_VIOLATION', 'IDEMPOTENCY_MISMATCH']) {
    assert(api.components.schemas.ErrorResponse.properties.code.enum.includes(code));
    assert(Object.values(api.components.responses).some(r => Object.values(r.content?.['application/json']?.examples || {}).some(e => e.value.code === code)));
  }
  for (const path of ['/books', '/readers', '/loans'])
    for (const name of ['page', 'limit', 'sort', 'order']) assert(deref.paths[path].get.parameters.some(p => p.name === name));
  const styles = fs.readFileSync('STYLE.md', 'utf8').match(/^\d+\. /gm) || [];
  assert(styles.length >= 5 && styles.length <= 10);
  console.log(`PASS: YAML, OpenAPI 3.1, refs, ${operations.length} operations, ${Object.keys(schemas).length} schemas, ${examples} example occurrences, negative schema checks.`);
  console.log('Business rules, concurrency, JWT and replay are documented obligations; no backend is exercised.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
