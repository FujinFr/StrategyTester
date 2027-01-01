// CrowdedTable — the coins where one side pays to keep its positions, one sortable row each.
import { Badge, DataTable, type DataTableColumn } from '@/common/components';
import { formatNumber, formatPercent, NOT_A_NUMBER } from '@/common/utils/format';
import type { CrowdedCoin } from '../utils/crowding';

const USD = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 });

const COLUMNS: DataTableColumn<CrowdedCoin>[] = [
  { id: 'coin', header: 'Asset', cell: ({ coin }) => <strong>{coin}</strong> },
  {
    id: 'cost', header: 'Cost over a year', align: 'right', mono: true,
    cell: ({ yearlyCostPct }) => formatPercent(yearlyCostPct, 0), sortValue: ({ yearlyCostPct }) => yearlyCostPct,
  },
  {
    id: 'open', header: 'Open positions', align: 'right', mono: true,
    cell: ({ openInterestUsd }) => USD.format(openInterestUsd), sortValue: ({ openInterestUsd }) => openInterestUsd,
  },
  {
    id: 'days', header: 'Days to close them', align: 'right', mono: true,
    cell: ({ daysToClose }) => formatNumber(daysToClose ?? NaN, 1), sortValue: ({ daysToClose }) => daysToClose,
  },
  {
    id: 'change', header: 'Price, 24 h', align: 'right', mono: true,
    cell: ({ dayChangePct }) => (dayChangePct === null
      ? NOT_A_NUMBER
      : <Badge tone={dayChangePct > 0 ? 'up' : dayChangePct < 0 ? 'down' : 'neutral'}>{formatPercent(dayChangePct, 1)}</Badge>),
    sortValue: ({ dayChangePct }) => dayChangePct,
  },
];

export default function CrowdedTable({ coins }: { coins: CrowdedCoin[] }) {
  return <DataTable rows={coins} columns={COLUMNS} rowKey={({ coin }) => coin} ariaLabel="Crowded assets" empty="No asset in this case right now." />;
}
