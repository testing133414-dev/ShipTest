import { test } from 'node:test';
import assert from 'node:assert/strict';
import { echo } from '../echo.js';

const TYPE_CASES = [
  [{}, 'object'],
  [{ a: 1, b: { c: [1, 2] } }, 'object'],
  [[], 'array'],
  [[1, 2, 3], 'array'],
  ['hello', 'string'],
  ['', 'string'],
  [42, 'number'],
  [3.14, 'number'],
  [0, 'number'],
  [true, 'boolean'],
  [false, 'boolean'],
  [null, 'null'],
];

for (const [value, expected] of TYPE_CASES) {
  test(`detects ${JSON.stringify(value)} as ${expected}`, () => {
    const { status, body } = echo({ value });
    assert.equal(status, 200);
    assert.equal(body.type, expected);
    assert.deepEqual(body.value, value);
  });
}

test('falsy values are echoed, not dropped', () => {
  for (const value of [0, false, '', null]) {
    const { body } = echo({ value });
    assert.ok('value' in body);
    assert.deepEqual(body.value, value);
  }
});

test('null returns the key with type null', () => {
  const { body } = echo({ value: null });
  assert.equal(body.value, null);
  assert.equal(body.type, 'null');
});

test('nested structures echo unchanged', () => {
  const value = { a: [1, { b: 'c' }], d: { e: [true, null] } };
  assert.deepEqual(echo({ value }).body.value, value);
});

test('unicode, emoji and escapes round-trip unchanged', () => {
  for (const value of ['héllo', '日本語', '🎉🚀', 'line\nbreak\t"quoted"']) {
    assert.equal(echo({ value }).body.value, value);
  }
});

test('extra keys are ignored', () => {
  const { status, body } = echo({ value: 1, extra: 'ignored' });
  assert.equal(status, 200);
  assert.deepEqual(body, { value: 1, type: 'number' });
});

test('missing value key is rejected', () => {
  const { status, body } = echo({ foo: 'bar' });
  assert.equal(status, 400);
  assert.equal(body.error, "Request body must include a 'value' key.");
});

test('non-object bodies are rejected', () => {
  for (const payload of [[1, 2], 'text', 42, true, null]) {
    const { status, body } = echo(payload);
    assert.equal(status, 400);
    assert.equal(body.error, 'Request body must be a JSON object.');
  }
});
