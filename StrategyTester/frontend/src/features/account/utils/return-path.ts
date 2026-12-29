// Where to go after signing in, carried by `?next=`. The value comes from the address bar: only a path of this app is followed.
const DEFAULT_PATH = '/backtest';
const PARAM = 'next';

export function signInPath(from: string): string {
  return `/sign-in?${PARAM}=${encodeURIComponent(from)}`;
}

/** `//host` and `/\host` leave the site; browsers also drop tabs and line breaks, so `/<tab>/host` does too. */
export function returnPath(params: URLSearchParams): string {
  const path: string = params.get(PARAM) ?? '';
  return /^\/(?![/\\])[^\s\\]*$/.test(path) ? path : DEFAULT_PATH;
}
