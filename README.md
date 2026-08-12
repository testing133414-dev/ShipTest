Minimal zero-dependency JSON API exposing a single arithmetic endpoint.

## Run

    npm start

Listens on http://localhost:8787 (override with PORT).

## Endpoint

POST /api/calc

    { "a": 2, "b": 3, "operation": "add" }

Returns 200:

    { "result": 5, "operation": "add" }

Operations: add, subtract, multiply, divide.
All failures return 400 with { "error": "<message>" }.