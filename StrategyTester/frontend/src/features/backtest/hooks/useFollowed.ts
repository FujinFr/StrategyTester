// useFollowed — the strategies the signed-in user follows, kept in this browser.
import { useContext, useState } from 'react';
import { HistoryOwnerContext } from '../context/history-owner';
import type { TestedStrategy } from '../types';
import { followedKey, isSameFollowing, MAX_FOLLOWED, readFollowed, toFollowed, writeFollowed, type Followed } from '../utils/followed';

export type FollowOutcome = 'followed' | 'full' | 'refused';

export interface FollowedStrategies {
  followed: Followed[];
  /** False when nobody is known to be signed in: nothing can be kept. */
  canFollow: boolean;
  /** From now on. What is already followed keeps its first day. */
  follow: (tested: TestedStrategy) => FollowOutcome;
  /** False when the browser refused. */
  stop: (one: Followed) => boolean;
}

export function useFollowed(): FollowedStrategies {
  const owner: string | null = useContext(HistoryOwnerContext);
  const key: string | null = owner === null ? null : followedKey(owner);
  const [followed, setFollowed] = useState<Followed[]>(() => (key === null ? [] : readFollowed(key)));

  const write = (next: Followed[]): boolean => {
    if (key === null || !writeFollowed(key, next)) return false;
    setFollowed(next);
    return true;
  };
  // both read the storage again: another tab may have changed it
  const follow = (tested: TestedStrategy): FollowOutcome => {
    if (key === null) return 'refused';
    const kept: Followed[] = readFollowed(key);
    const one: Followed = toFollowed(tested, new Date());
    if (kept.some((other) => isSameFollowing(other, one))) {
      setFollowed(kept);
      return 'followed';
    }
    if (kept.length >= MAX_FOLLOWED) return 'full';
    return write([...kept, one]) ? 'followed' : 'refused';
  };
  const stop = (one: Followed): boolean => key !== null && write(readFollowed(key).filter((other) => !isSameFollowing(other, one)));
  return { followed, canFollow: key !== null, follow, stop };
}
