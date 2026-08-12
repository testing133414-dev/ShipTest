# Echo API

Minimal zero-dependency JSON API. No authentication, no external services.

## Run

    npm start

Listens on http://localhost:8787 (override with `PORT`).

## Test

    npm test

Unit tests cover type detection and validation; integration tests bind an
ephemeral port and exercise every documented error scenario.

## POST /api/echo

Returns the value it was sent plus the detected JSON type. Intended as a
deterministic round-trip fixture for SDK and client integration tests.

Request:

    { "value": <any JSON value> }

Response `200`:

    { "value": <same value>, "type": "object" | "array" | "string" | "number" | "boolean" | "null" }

Examples:

    { "value": "hello" }   ->  { "value": "hello", "type": "string" }
    { "value": 42 }        ->  { "value": 42, "type": "number" }
    { "value": true }      ->  { "value": true, "type": "boolean" }
    { "value": [1,2,3] }   ->  { "value": [1,2,3], "type": "array" }
    { "value": {"a":1} }   ->  { "value": {"a":1}, "type": "object" }
    { "value": null }      ->  { "value": null, "type": "null" }

### Behaviour notes

- Arrays report `array` and null reports `null`, because `typeof` returns
  `"object"` for both.
- Falsy values (`0`, `false`, `""`, `null`) round-trip unchanged. Presence of the
  `value` key is checked, not its truthiness.
- Keys other than `value` are ignored.
- Duplicate `value` keys resolve **last-wins**, matching `JSON.parse`. For
  `{"value":1,"value":2}` the response is `2`.
- Numbers are parsed as IEEE-754 doubles. Values beyond
  `Number.MAX_SAFE_INTEGER` (9007199254740991) lose precision — for example
  `12345678901234567890` echoes as `12345678901234567000`. Send large values as
  strings if exactness matters.
- Unicode, emoji and escape sequences round-trip unchanged.
- The endpoint is stateless, so concurrent requests cannot interfere.

## Errors

All failures return `{ "error": "<message>" }` with no stack trace.

| Status | Condition | Message |
|---|---|---|
| 400 | Content-Type is not `application/json` | `Content-Type must be application/json.` |
| 400 | Body is empty | `Request body is required.` |
| 400 | Body is not valid JSON | `Request body must be valid JSON.` |
| 400 | Body exceeds 4096 bytes | `Request body must not exceed 4096 bytes.` |
| 400 | Body is not a JSON object | `Request body must be a JSON object.` |
| 400 | Body has no `value` key | `Request body must include a 'value' key.` |
| 404 | Unknown path | `Not found.` |
| 405 | Method other than POST | `Method not allowed. Use POST.` (with `Allow: POST`) |
| 500 | Defect in handler logic | `Internal server error.` |

A body of exactly 4096 bytes is accepted; 4097 is rejected. The limit is
measured in **bytes**, so multi-byte characters count fully. It is enforced as
chunks arrive, so `Transfer-Encoding: chunked` is covered too. An oversized body
stops being buffered immediately and the remainder is drained, so memory stays
bounded while the 400 response is still delivered.

No input produces a 500 — every input-driven path is validated and answers 400.
