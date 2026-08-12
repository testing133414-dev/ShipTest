/**
 * Calculator — pure request/response logic for POST /api/calc.
 *
 * Free of HTTP concerns so it can be unit tested directly and mounted by server.js.
 *
 * Numeric edge cases, per the PRD:
 *  - Native JS arithmetic, so 0.1 + 0.2 === 0.30000000000000004. Rounding is out
 *    of scope; callers format for display.
 *  - Negative zero (0 * -1) is normalised to 0 so no response contains "-0".
 *  - Extra body fields are ignored rather than rejected, keeping the endpoint
 *    forward-compatible.
 *  - Response size is provably bounded: the longest finite double serialises to
 *    23 characters ("1.7976931348623157e+308"), giving a worst-case body of
 *    about 60 bytes — well inside the 200-byte limit.
 */

export const OPERATIONS = Object.freeze(['add', 'subtract', 'multiply', 'divide']);

/**
 * @param {unknown} payload Parsed JSON request body.
 * @returns {{ status: number, body: object }}
 */
export function calculate(payload) {
  if (!isPlainObject(payload)) {
    return fail('Request body must be a JSON object.');
  }

  const { a, b, operation } = payload;

  if (!isFiniteNumber(a) || !isFiniteNumber(b)) {
    return fail(
      "Both 'a' and 'b' must be finite numbers. Numeric strings such as \"3\" are not accepted."
    );
  }

  if (!OPERATIONS.includes(operation)) {
    return fail(`'operation' must be one of: ${OPERATIONS.join(', ')}.`);
  }

  if (operation === 'divide' && b === 0) {
    return fail('Division by zero is not allowed.');
  }

  return { status: 200, body: { result: compute(a, b, operation), operation } };
}

function compute(a, b, operation) {
  let result;

  switch (operation) {
    case 'add':
      result = a + b;
      break;
    case 'subtract':
      result = a - b;
      break;
    case 'multiply':
      result = a * b;
      break;
    case 'divide':
      result = a / b;
      break;
    default:
      throw new Error(`Unhandled operation: ${operation}`);
  }

  // Normalise -0 to 0 so the response never carries a signed zero.
  return result === 0 ? 0 : result;
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function fail(message) {
  return { status: 400, body: { error: message } };
}
