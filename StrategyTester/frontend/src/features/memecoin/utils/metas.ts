// The windows offered by the metas page, kept in the URL.
import { META_WINDOWS, type MetaWindow } from '../types';

export const DEFAULT_META_WINDOW: MetaWindow = 24;

/** The `hours` search param; anything unknown (hand-edited URL) → the default. */
export function parseMetaWindow(value: string | null): MetaWindow {
  return META_WINDOWS.find((hours) => String(hours) === value) ?? DEFAULT_META_WINDOW;
}
