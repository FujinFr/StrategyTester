// TradesTable — one row per closed trade, on the shared DataTable.
import { Badge, DataTable, type DataTableColumn } from '@/common/components';
import { formatNumber, formatPercent, formatUtc } from '@/common/utils/format';
import type { TradeDto } from '../types';

const COLUMNS: DataTableColumn<TradeDto>[] = [
  { id: 'side', header: 'Sens', cell: (t) => <Badge tone={t.side === 'LONG' ? 'accent' : 'neutral'}>{t.side}</Badge> },
  { id: 'entryTime', header: 'Entrée', mono: true, cell: (t) => formatUtc(t.entryTime * 1000) },
  { id: 'exitTime', header: 'Sortie', mono: true, cell: (t) => formatUtc(t.exitTime * 1000) },
  { id: 'entryPrice', header: "Prix d'entrée", align: 'right', mono: true, cell: (t) => formatNumber(t.entryPrice) },
  { id: 'exitPrice', header: 'Prix de sortie', align: 'right', mono: true, cell: (t) => formatNumber(t.exitPrice) },
  { id: 'returnPct', header: 'Résultat', align: 'right', mono: true,
    cell: (t) => <Badge tone={t.returnPct >= 0 ? 'up' : 'down'}>{formatPercent(t.returnPct)}</Badge> },
];

// One position at a time in the engine, so one entry per bar: the entry time identifies a trade.
const tradeKey = (t: TradeDto): string => String(t.entryTime);

type Props = {
  trades: TradeDto[];
};

export default function TradeTable({ trades }: Props) {
  return (
    <DataTable rows={trades} columns={COLUMNS} rowKey={tradeKey} ariaLabel="Trades" empty="Aucun trade sur la période." />
  );
}
