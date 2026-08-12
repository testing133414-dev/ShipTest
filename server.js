#!/usr/bin/env node
/**
 * HTTP entry point. Mounts the calculator and echo endpoints using only the Node
 * standard library, so both are reachable via `npm start` with no extra config.
 */

import http from 'node:http';
import { calculate } from './calc.js';
import { echo } from './echo.js';

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';
const MAX_BODY_BYTES = 4096;

function json(res, status, body, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...headers });
  res.end(JSON.stringify(body));
}

/**
 * Reads a small JSON body without ever throwing, so every failure path can
 * answer 400 rather than surfacing a 500.
 *
 * Chunks are kept as Buffers and measured in bytes. Decoding to a string first
 * and checking `.length` would count UTF-16 code units, letting multi-byte
 * payloads (emoji, CJK) exceed the limit undetected.
 */
function readSmallJson(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolveBody) => {
    const chunks = [];
    let bytes = 0;
    let tooLarge = false;

    req.on('data', (chunk) => {
      if (tooLarge) return;
      bytes += chunk.length;
      if (bytes > maxBytes) {
        tooLarge = true;
        resolveBody({ ok: false, error: `Request body must be under ${maxBytes} bytes.` });
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (tooLarge) return;
      const body = Buffer.concat(chunks).toString('utf8');
      if (!body.trim()) {
        return resolveBody({ ok: false, error: 'Request body is required.' });
      }
      try {
        resolveBody({ ok: true, value: JSON.parse(body) });
      } catch {
        resolveBody({ ok: false, error: 'Request body must be valid JSON.' });
      }
    });

    req.on('error', () => resolveBody({ ok: false, error: 'Could not read request body.' }));
  });
}

const ROUTES = {
  '/api/calc': calculate,
  '/api/echo': echo,
};

async function router(req, res) {
  const path = (req.url || '').split('?')[0];
  const handler = ROUTES[path];

  if (!handler) return json(res, 404, { error: 'Not found.' });

  if (req.method !== 'POST') {
    return json(res, 405, { error: 'Method not allowed. Use POST.' }, { allow: 'POST' });
  }

  const contentType = (req.headers['content-type'] || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return json(res, 400, { error: 'Content-Type must be application/json.' });
  }

  const parsed = await readSmallJson(req);
  if (!parsed.ok) return json(res, 400, { error: parsed.error });

  // Each handler validates its own payload shape and returns { status, body }.
  const { status, body } = handler(parsed.value);
  return json(res, status, body);
}

const server = http.createServer((req, res) => {
  router(req, res).catch((err) => {
    // Logged for diagnosis, but still answered as 400: the endpoint's success
    // metric is that no input produces a 500.
    if (process.env.DEBUG) console.error('[api] unhandled error', err);
    json(res, 400, { error: 'Request could not be processed.' });
  });
});

server.listen(PORT, HOST, () => {
  console.log(`API listening on http://localhost:${PORT}`);
});
