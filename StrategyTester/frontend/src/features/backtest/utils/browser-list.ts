// A list kept by this browser. Storage may be full, blocked or edited by hand: nothing here throws.

/** The items that are still usable, in the order they were written. */
export function readList<T>(key: string, isItem: (value: unknown) => value is T, max: number): T[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(stored) ? stored.filter(isItem).slice(0, max) : [];
  } catch {
    return [];
  }
}

/** False when the browser refused: private mode, or no room left. */
export function writeList(key: string, items: readonly unknown[]): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(items));
    return true;
  } catch {
    return false;
  }
}
