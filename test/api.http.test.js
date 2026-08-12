import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApiServer } from '../server.js';

let server;
let base;

before(async () => {
  server = createApiServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((r) => server.close(r));
});

/** POST with a raw string body and optional headers. */
function post(path, body, headers = { 'content-type': 'application/json' }) {
  return fetch(`${base}${path}`, { method: 'POST', headers, body });
}

/* ── success ──────────────────────────────────────────── */

test('echoes a value with its type', async () => {
  const res = await post('/api/echo', JSON.stringify({ value: [1, 2, 3] }));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { value: [1, 2, 3], type: 'array' });
});

test('accepts Content-Type with a charset parameter', async () => {
  const res = await post('/api/echo', JSON.stringify({ value: 'x' }), {
    'content-type': 'application/json; charset=utf-8',
  });
  assert.equal(res.status, 200);
});

/* ── every defined error scenario ─────────────────────── */

test('malformed JSON returns 400', async () => {
  const res = await post('/api/echo', 'not json');
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, 'Request body must be valid JSON.');
});

test('empty body returns 400', async () => {
  const res = await post('/api/echo', '');
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, 'Request body is required.');
});

test('missing Content-Type returns 400', async () => {
  const res = await post('/api/echo', JSON.stringify({ value: 1 }), {});
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, 'Content-Type must be application/json.');
});

test('non-object top-level body returns 400', async () => {
  const res = await post('/api/echo', JSON.stringify([1, 2]));
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, 'Request body must be a JSON object.');
});

test('missing value key returns 400', async () => {
  const res = await post('/api/echo', JSON.stringify({ foo: 1 }));
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, "Request body must include a 'value' key.");
});

test('non-POST methods return 405 with Allow: POST', async () => {
  for (const method of ['GET', 'PUT', 'DELETE', 'PATCH']) {
    const res = await fetch(`${base}/api/echo`, { method });
    assert.equal(res.status, 405);
    assert.equal(res.headers.get('allow'), 'POST');
  }
});

test('unknown path returns 404', async () => {
  const res = await post('/api/nope', JSON.stringify({ value: 1 }));
  assert.equal(res.status, 404);
});

/* ── size boundary ────────────────────────────────────── */

// `{"value":"…"}` is 12 bytes of envelope, so pad to hit the limit exactly.
const envelope = 12;

test('a body of exactly 4096 bytes is accepted', async () => {
  const body = JSON.stringify({ value: 'a'.repeat(4096 - envelope) });
  assert.equal(Buffer.byteLength(body), 4096);
  const res = await post('/api/echo', body);
  assert.equal(res.status, 200);
});

test('a body of 4097 bytes is rejected', async () => {
  const body = JSON.stringify({ value: 'a'.repeat(4097 - envelope) });
  assert.equal(Buffer.byteLength(body), 4097);
  const res = await post('/api/echo', body);
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, 'Request body must not exceed 4096 bytes.');
});

test('the limit is measured in bytes, not characters', async () => {
  // Each emoji is 4 UTF-8 bytes, so 1100 of them exceed 4096 bytes while being
  // only 2200 UTF-16 code units.
  const body = JSON.stringify({ value: '🚀'.repeat(1100) });
  assert.ok(Buffer.byteLength(body) > 4096);
  const res = await post('/api/echo', body);
  assert.equal(res.status, 400);
});

/* ── documented edge cases ────────────────────────────── */

test('duplicate value keys resolve last-wins', async () => {
  const res = await post('/api/echo', '{"value":1,"value":2}');
  assert.equal(res.status, 200);
  assert.equal((await res.json()).value, 2);
});

test('numbers beyond MAX_SAFE_INTEGER stay numbers, with documented precision loss', async () => {
  const res = await post('/api/echo', '{"value":12345678901234567890}');
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.type, 'number');
});

test('no input produces a 5xx', async () => {
  const inputs = ['', 'null', '[]', '"s"', '{}', '{bad', '{"value":'];
  for (const input of inputs) {
    const res = await post('/api/echo', input);
    assert.ok(res.status < 500, `${input} produced ${res.status}`);
  }
});

test('concurrent requests do not interfere', async () => {
  const results = await Promise.all(
    Array.from({ length: 25 }, (_, i) =>
      post('/api/echo', JSON.stringify({ value: i })).then((r) => r.json())
    )
  );
  results.forEach((body, i) => assert.equal(body.value, i));
});
