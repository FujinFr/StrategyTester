// The figures of a backtest as sortable DataTable columns, for any row that has them or not (a coin, a rule).
import { Badge, type DataTableColumn } from '@/common/components';
import { formatNumber, formatPercent, NOT_A_NUMBER } from '@/common/utils/format';
import type { MetricsDto } from '../types';

type WithMetrics = { metrics: MetricsDto | null };

export function metricColumns<Row extends WithMetrics>(): DataTableColumn<Row>[] {
  return [
    {
      ...metric<Row>('totalReturnPct', 'Rendement', formatPercent),
      cell: ({ metrics }) => (metrics
        ? <Badge tone={metrics.totalReturnPct > 0 ? 'up' : metrics.totalReturnPct < 0 ? 'down' : 'neutral'}>{formatPercent(metrics.totalReturnPct)}</Badge>
        : NOT_A_NUMBER),
    },
    metric<Row>('sharpe', 'Sharpe', formatNumber),
    metric<Row>('maxDDPct', 'Max drawdown', formatPercent),
    metric<Row>('winRatePct', 'Trades gagnants', formatPercent),
    metric<Row>('numTrades', 'Trades', String),
  ];
}

function metric<Row extends WithMetrics>(id: keyof MetricsDto, header: string, format: (value: number) => string): DataTableColumn<Row> {
  return {
    id, header, align: 'right', mono: true,
    cell: ({ metrics }) => (metrics ? format(metrics[id]) : NOT_A_NUMBER),
    sortValue: ({ metrics }) => (metrics ? metrics[id] : null),
  };
}
