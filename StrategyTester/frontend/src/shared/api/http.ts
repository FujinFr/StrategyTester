// One fetch wrapper for every module: RELATIVE url (nginx/Vite proxy routes /api/...),
// JSON, and a thrown error carrying the status. Replaces the hard-coded localhost:8080 later.
export class HttpError extends Error {
  readonly status: number;
  readonly body: string;

  constructor(status: number, body: string) {
    super(`HTTP ${status}`);
    this.status = status;
    this.body = body;
  }
}

export async function getJson<T>(path: string): Promise<T> {
  void path;
  throw new Error('TODO getJson');
}

export async function postJson<T>(path: string, body: unknown): Promise<T> {
  void [path, body];
  throw new Error('TODO postJson');
}
