// Helpers shared by every cursor-paginated memecoin list (tokens, positions).
import { HttpError } from '@/common/api/http';

/** All the loaded pages as one list, each key kept once (first occurrence) whatever the pages contain. */
export function mergePages<T>(pages: ReadonlyArray<{ items: T[] }>, keyOf: (item: T) => string): T[] {
  const byKey = new Map<string, T>();
  for (const page of pages) {
    for (const item of page.items) {
      const key = keyOf(item);
      if (!byKey.has(key)) byKey.set(key, item);
    }
  }
  return [...byKey.values()];
}

/** The detail routes answer 404 for an unknown key and 400 for a string that cannot be one: both mean "no such item". */
export function isNotFound(error: unknown): boolean {
  return error instanceof HttpError && (error.status === 404 || error.status === 400);
}

/** 404 alone, for a route without a key: the worker has written nothing yet. A 400 there is a real failure. */
export function isNotComputed(error: unknown): boolean {
  return error instanceof HttpError && error.status === 404;
}
