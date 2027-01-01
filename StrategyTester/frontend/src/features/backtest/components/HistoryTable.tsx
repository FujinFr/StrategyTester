// HistoryTable — one row per backtest already run, sortable by its figures.
import { Badge, Button, DataTable, type DataTableColumn } from '@/common/components';
import { formatInstant, formatPercent, formatUtcDay } from '@/common/utils/format';
import type { HistoryEntry } from '../utils/history';

type Props = {
  entries: HistoryEntry[];
  onOpen: (entry: HistoryEntry) => void;
  busy: boolean;
};

export default function HistoryTable({ entries, onOpen, busy }: Props) {
  const columns: DataTableColumn<HistoryEntry>[] = [
    { id: 'strategy', header: 'Strategy', cell: ({ tested }) => tested.name },
    { id: 'market', header: 'Market', cell: ({ tested: { market } }) => `${market.coin}, ${market.interval}` },
    { id: 'period', header: 'Period', mono: true, cell: ({ tested: { market } }) => `${formatUtcDay(market.beginTime)} to ${formatUtcDay(market.endTime)}` },
    { id: 'return', header: 'Return', align: 'right', mono: true, sortValue: (e) => e.totalReturnPct, cell: (e) => <Return pct={e.totalReturnPct} /> },
    { id: 'holding', header: 'Holding', align: 'right', mono: true, sortValue: (e) => e.holdingReturnPct, cell: (e) => formatPercent(e.holdingReturnPct ?? NaN) },
    { id: 'drop', header: 'Worst drop', align: 'right', mono: true, sortValue: (e) => e.maxDDPct, cell: (e) => formatPercent(e.maxDDPct ?? NaN) },
    { id: 'trades', header: 'Trades', align: 'right', mono: true, sortValue: (e) => e.numTrades, cell: (e) => e.numTrades },
    { id: 'ranAt', header: 'Run on', mono: true, sortValue: (e) => Date.parse(e.ranAt), cell: (e) => formatInstant(e.ranAt) },
    { id: 'open', header: 'Report', cell: (e) => <Button variant="ghost" busy={busy} onClick={() => onOpen(e)}>Open<span className="st-sr-only">{` ${e.tested.name} on ${e.tested.market.coin}`}</span></Button> },
  ];
  return <DataTable rows={entries} columns={columns} rowKey={entryKey} ariaLabel="Past tests" />;
}

function entryKey({ ranAt, tested }: HistoryEntry): string {
  return `${ranAt} ${tested.name}`;
}

function Return({ pct }: { pct: number | null }) {
  if (pct === null) return <>{formatPercent(NaN)}</>;
  return <Badge tone={pct >= 0 ? 'up' : 'down'}>{formatPercent(pct)}</Badge>;
}
