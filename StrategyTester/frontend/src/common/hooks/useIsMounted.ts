import { useCallback, useEffect, useRef } from 'react';

/** Tells, once an answer arrives, whether the page that asked is still shown: a page already left must not navigate. */
export function useIsMounted(): () => boolean {
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  return useCallback(() => mounted.current, []);
}
