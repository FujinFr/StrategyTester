// The "status" filter of a list page, kept in the URL (`?status=`) so a reload, a shared link and "back" keep it.
import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { SetURLSearchParams } from 'react-router-dom';

/**
 * [status, setStatus]. `parse` turns the raw param into a known status (anything else, e.g. a hand-edited URL, means
 * "no filter"). `setStatus(undefined)` clears the param; the history entry is replaced, not stacked.
 */
export function useStatusParam<S extends string>(
  parse: (value: string | null) => S | undefined,
): [S | undefined, (next: S | undefined) => void] {
  const [searchParams, setSearchParams]: [URLSearchParams, SetURLSearchParams] = useSearchParams();
  const status: S | undefined = parse(searchParams.get('status'));
  const setStatus = useCallback(
    (next: S | undefined) => setSearchParams(next === undefined ? {} : { status: next }, { replace: true }),
    [setSearchParams],
  );
  return [status, setStatus];
}
