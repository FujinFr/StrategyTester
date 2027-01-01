// TradeTable — one row per closed trade, on the shared DataTable.
import { Badge, DataTable, type DataTableColumn } from '@/common/components';
import { formatPercent, formatPrice, formatUtc } from '@/common/utils/format';
import type { TradeDto } from '../types';

const COLUMNS: DataTableColumn<TradeDto>[] = [
  { id: 'side', header: 'Side', cell: (t) => <Badge tone={t.side === 'LONG' ? 'accent' : 'neutral'}>{t.side}</Badge> },
  { id: 'entryTime', header: 'Entry (UTC)', mono: true, cell: (t) => formatUtc(t.entryTime * 1000) },
  { id: 'exitTime', header: 'Exit (UTC)', mono: true, cell: (t) => formatUtc(t.exitTime * 1000) },
  { id: 'entryPrice', header: "Entry price", align: 'right', mono: true, cell: (t) => formatPrice(t.entryPrice) },
  { id: 'exitPrice', header: 'Exit price', align: 'right', mono: true, cell: (t) => formatPrice(t.exitPrice) },
  { id: 'returnPct', header: 'Result', align: 'right', mono: true,
    cell: (t) => <Badge tone={t.returnPct >= 0 ? 'up' : 'down'}>{formatPercent(t.returnPct)}</Badge> },
];

// One position at a time in the engine, so one entry per bar: the entry time identifies a trade.
const tradeKey = (t: TradeDto): string => String(t.entryTime);

type Props = {
  trades: TradeDto[];
};

export default function TradeTable({ trades }: Props) {
  return (
    <DataTable rows={trades} columns={COLUMNS} rowKey={tradeKey} ariaLabel="Trades" empty="No trade over the period." />
  );
}
