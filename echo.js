export function echo(payload) {
  return { value: payload.value, type: typeof payload.value };
}