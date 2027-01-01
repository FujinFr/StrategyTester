// useSavedStrategies — the strategies the signed-in user named and kept in this browser.
import { useContext, useState } from 'react';
import { HistoryOwnerContext } from '../context/history-owner';
import type { Rule } from '../types';
import { readSaved, savedKey, withStrategy, writeSaved, type SavedStrategy, type SaveOutcome } from '../utils/saved-strategies';

export interface SavedStrategies {
  saved: SavedStrategy[];
  /** False when nobody is known to be signed in: nothing can be kept. */
  canSave: boolean;
  save: (name: string, rule: Rule) => SaveOutcome;
  /** False when the browser refused. */
  remove: (name: string) => boolean;
}

export function useSavedStrategies(): SavedStrategies {
  const owner: string | null = useContext(HistoryOwnerContext);
  const key: string | null = owner === null ? null : savedKey(owner);
  const [saved, setSaved] = useState<SavedStrategy[]>(() => (key === null ? [] : readSaved(key)));

  const write = (next: SavedStrategy[]): boolean => {
    if (key === null || !writeSaved(key, next)) return false;
    setSaved(next);
    return true;
  };
  // both read the storage again: another tab may have changed it
  const save = (name: string, rule: Rule): SaveOutcome => {
    if (key === null) return 'refused';
    const next: SavedStrategy[] | null = withStrategy(readSaved(key), name, rule);
    if (next === null) return 'full';
    return write(next) ? 'saved' : 'refused';
  };
  const remove = (name: string): boolean => key !== null && write(readSaved(key).filter((other) => other.name !== name));
  return { saved, canSave: key !== null, save, remove };
}
