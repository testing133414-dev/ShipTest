#!/usr/bin/env node
/**
 * HTTP entry point. Mounts the calculator at POST /api/calc using only the Node
 * standard library, so the endpoint is reachable via `npm start` with no
 * additional dependencies or configuration.
 */

import http from 'node:http';
import { calculate } from './calc.js';

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';
const ROUTE = '/api/calc';
const MAX_BODY_BYTES = 1024;

function json(res, status, body, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...headers });
  res.end(JSON.stringify(body));
}

/**
 * Reads a small JSON body without ever throwing, so every failure path can
 * answer 400. The endpoint's success metric is zero 500-level responses.
 */
function readSmallJson(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolveBody) => {
    let body = '';
    let tooLarge = false;

    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      if (tooLarge) return;
      body += chunk;
      if (body.length > maxBytes) {
        tooLarge = true;
        resolveBody({ ok: false, error: `Request body must be under ${maxBytes} bytes.` });
      }
    });
    req.on('end', () => {
      if (tooLarge) return;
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

async function router(req, res) {
  const path = (req.url || '').split('?')[0];

  if (path !== ROUTE) {
    return json(res, 404, { error: 'Not found.' });
  }

  if (req.method !== 'POST') {
    return json(res, 405, { error: 'Method not allowed. Use POST.' }, { allow: 'POST' });
  }

  const contentType = (req.headers['content-type'] || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return json(res, 400, { error: 'Content-Type must be application/json.' });
  }

  const parsed = await readSmallJson(req);
  if (!parsed.ok) {
    return json(res, 400, { error: parsed.error });
  }

  const { status, body } = calculate(parsed.value);
  return json(res, status, body);
}

const server = http.createServer((req, res) => {
  // Never leak a stack trace; any unexpected failure still answers JSON.
  router(req, res).catch(() => json(res, 400, { error: 'Request could not be processed.' }));
});

server.listen(PORT, HOST, () => {
  console.log(`Calculator API listening on http://localhost:${PORT}${ROUTE}`);
});
