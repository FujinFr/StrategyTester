// The trades of a report as CSV: instants in ISO 8601 UTC, figures unrounded. Pure.
import { toCsv } from '@/common/utils/csv';
import type { TradeDto } from '../types';

const HEADER = ['side', 'entry_time', 'entry_price', 'exit_time', 'exit_price', 'return_pct'];

export function tradesToCsv(trades: TradeDto[]): string {
  return toCsv(HEADER, trades.map((t) => [t.side, toIso(t.entryTime), t.entryPrice, toIso(t.exitTime), t.exitPrice, t.returnPct]));
}

function toIso(seconds: number): string {
  return new Date(seconds * 1000).toISOString();
}
