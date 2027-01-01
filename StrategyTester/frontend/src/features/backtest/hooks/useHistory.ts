// useHistory — the backtests this browser kept for the signed-in user.
import { useContext, useState } from 'react';
import { HistoryOwnerContext } from '../context/history-owner';
import type { BacktestReport } from '../types';
import { clearHistory, historyKey, readHistory, toEntry, withEntry, writeHistory, type HistoryEntry } from '../utils/history';

export interface History {
  entries: HistoryEntry[];
  /** Does nothing for a report that does not say what was tested. */
  remember: (report: BacktestReport) => void;
  clear: () => void;
}

export function useHistory(): History {
  const owner: string | null = useContext(HistoryOwnerContext);
  const key: string | null = owner === null ? null : historyKey(owner);
  const [entries, setEntries] = useState<HistoryEntry[]>(() => (key === null ? [] : readHistory(key)));

  const remember = (report: BacktestReport) => {
    if (key === null || !report.tested) return;
    // read again: another tab may have added to it
    const next: HistoryEntry[] = withEntry(readHistory(key), toEntry(report, report.tested, new Date()));
    if (writeHistory(key, next)) setEntries(next);
  };
  const clear = () => {
    if (key !== null) clearHistory(key);
    setEntries([]);
  };
  return { entries, remember, clear };
}
