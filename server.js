#!/usr/bin/env node
/**
 * HTTP entry point. Mounts the echo endpoint using only the Node standard
 * library, so it is reachable via `npm start` with no extra configuration.
 *
 * The server factory is exported so the integration test suite can bind an
 * ephemeral port instead of the configured one.
 */

import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { echo } from './echo.js';

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';
const MAX_BODY_BYTES = 4096;

const ROUTES = {
  '/api/echo': echo,
};

function json(res, status, body, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...headers });
  res.end(JSON.stringify(body));
}

/** Exact media-type match, ignoring parameters such as `; charset=utf-8`. */
function isJsonContentType(header) {
  return (header || '').split(';')[0].trim().toLowerCase() === 'application/json';
}

/**
 * Reads a small JSON body without ever throwing, so every input-driven failure
 * answers 400.
 *
 * Chunks are kept as Buffers and counted in bytes. Decoding to a string first
 * and checking `.length` would count UTF-16 code units, letting multi-byte
 * payloads (emoji, CJK) exceed the limit undetected. Counting as chunks arrive
 * also enforces the limit for `Transfer-Encoding: chunked`, where no
 * Content-Length is available.
 *
 * Exactly MAX_BODY_BYTES is accepted; one byte more is rejected.
 */
function readSmallJson(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolveBody) => {
    let chunks = [];
    let bytes = 0;
    let settled = false;

    const settle = (result) => {
      if (settled) return;
      settled = true;
      resolveBody(result);
    };

    req.on('data', (chunk) => {
      if (settled) return;
      bytes += chunk.length;
      if (bytes > maxBytes) {
        settle({ ok: false, error: `Request body must not exceed ${maxBytes} bytes.` });
        // Release what was buffered and drain the rest without storing it, so
        // memory stays bounded. Destroying the request instead would close the
        // socket before the 400 response could be written.
        chunks = [];
        req.resume();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      const body = Buffer.concat(chunks).toString('utf8');
      if (!body.trim()) {
        return settle({ ok: false, error: 'Request body is required.' });
      }
      try {
        // Duplicate keys resolve last-wins, which is JSON.parse's defined behaviour.
        settle({ ok: true, value: JSON.parse(body) });
      } catch {
        settle({ ok: false, error: 'Request body must be valid JSON.' });
      }
    });

    req.on('error', () => settle({ ok: false, error: 'Could not read request body.' }));
  });
}

async function router(req, res) {
  const path = (req.url || '').split('?')[0];
  const handler = ROUTES[path];

  if (!handler) return json(res, 404, { error: 'Not found.' });

  if (req.method !== 'POST') {
    return json(res, 405, { error: 'Method not allowed. Use POST.' }, { allow: 'POST' });
  }

  if (!isJsonContentType(req.headers['content-type'])) {
    return json(res, 400, { error: 'Content-Type must be application/json.' });
  }

  const parsed = await readSmallJson(req);
  if (!parsed.ok) return json(res, 400, { error: parsed.error });

  // The handler validates its own payload shape and returns { status, body }.
  const { status, body } = handler(parsed.value);
  return json(res, status, body);
}

/** Creates the HTTP server without binding a port. */
export function createApiServer() {
  return http.createServer((req, res) => {
    router(req, res).catch((err) => {
      // Every input-driven path is validated above and answers 400, so reaching
      // here means a defect in handler logic. That is a server error and is
      // reported as one rather than mislabelled as a client error.
      console.error('[api] unhandled error', err);
      if (res.headersSent) return res.end();
      json(res, 500, { error: 'Internal server error.' });
    });
  });
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  createApiServer().listen(PORT, HOST, () => {
    console.log(`Echo API listening on http://localhost:${PORT}/api/echo`);
  });
}
