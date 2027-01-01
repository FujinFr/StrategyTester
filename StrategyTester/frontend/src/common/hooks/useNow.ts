import { useEffect, useState } from 'react';

/** The current time (epoch ms), read again every `everyMs`: keeps an age true on screen. */
export function useNow(everyMs: number): number {
  const [now, setNow] = useState<number>(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}
