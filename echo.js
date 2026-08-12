/**
 * Echo — pure request/response logic for POST /api/echo.
 *
 * Detects the JSON type of the supplied value. Arrays report "array" and null
 * reports "null", since typeof returns "object" for both in JavaScript.
 */

/**
 * @param {unknown} payload Parsed JSON request body.
 * @returns {{ status: number, body: object }}
 */
export function echo(payload) {
  if (!isPlainObject(payload)) {
    return fail('Request body must be a JSON object.');
  }

  // An explicit null is valid; a missing key is not.
  if (!Object.prototype.hasOwnProperty.call(payload, 'value')) {
    return fail("Request body must include a 'value' key.");
  }

  const { value } = payload;

  return { status: 200, body: { value, type: detectType(value) } };
}

/**
 * @param {unknown} value
 * @returns {"null"|"array"|"object"|"string"|"number"|"boolean"}
 */
function detectType(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail(message) {
  return { status: 400, body: { error: message } };
}
