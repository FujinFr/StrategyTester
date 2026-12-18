// Query string of a GET route, shared by every feature client (next to http.ts).

/** "?a=1&b=2" from the defined values only, each encoded; "" when there are none. */
export function queryString(values: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) {
    if (value !== undefined) params.set(name, String(value));
  }
  const text: string = params.toString();
  return text === '' ? '' : `?${text}`;
}
