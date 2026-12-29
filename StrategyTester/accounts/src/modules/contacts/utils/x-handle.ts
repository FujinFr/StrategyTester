const HANDLE = /^@?([a-z0-9_]{1,15})$/i;
const PROFILE_URL = /^(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter)\.com\/@?([a-z0-9_]{1,15})\/?(?:[?#].*)?$/i;
/** Pages of X itself, at the address of a profile. */
const RESERVED_PATHS = new Set(['home', 'search', 'explore', 'settings', 'messages', 'notifications', 'login', 'signup', 'i', 'intent', 'share', 'hashtag']);

/** The handle in lower case (X ignores the case) of `@Handle`, `handle` or a profile address; null for anything else. */
export function parseXHandle(text: string): string | null {
  const trimmed: string = text.trim();
  const typed: string | undefined = HANDLE.exec(trimmed)?.[1]?.toLowerCase();
  if (typed !== undefined) return typed;
  const fromUrl: string | undefined = PROFILE_URL.exec(trimmed)?.[1]?.toLowerCase();
  return fromUrl === undefined || RESERVED_PATHS.has(fromUrl) ? null : fromUrl;
}
