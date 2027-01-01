// PairingTable — which strategy smooths the risk of the first one: each of the others next to it, half of the capital each.
import { Card, DataTable, type DataTableColumn } from '@/common/components';
import { formatNumber, formatPercent } from '@/common/utils/format';
import type { PortfolioMetrics, PortfolioResponse } from '../types';
import { smoothsRisk } from '../utils/portfolio';

type Props = {
  portfolio: PortfolioResponse;
  /** One per rule, in the order of the answer. */
  labels: string[];
};

/** `isSmoother` is null on the line of the first strategy, which the others are compared to. */
type PairingRow = { label: string; metrics: PortfolioMetrics; isSmoother: boolean | null };

const COLUMNS: DataTableColumn<PairingRow>[] = [
  { id: 'rule', header: 'Strategy', cell: ({ label }) => <strong>{label}</strong> },
  { id: 'return', header: 'Return', align: 'right', mono: true, cell: ({ metrics }) => formatPercent(metrics.totalReturnPct) },
  { id: 'drawdown', header: 'Max drawdown', align: 'right', mono: true, cell: ({ metrics }) => formatPercent(metrics.maxDDPct) },
  { id: 'sharpe', header: 'Sharpe', align: 'right', mono: true, cell: ({ metrics }) => formatNumber(metrics.sharpe) },
  { id: 'smoother', header: 'Smooths the risk', align: 'right', cell: ({ isSmoother }) => (isSmoother === null ? '—' : isSmoother ? 'Yes' : 'No') },
];
const TITLE = 'Which one smooths the risk of the first strategy?';
const rowKey = ({ label }: PairingRow): string => label;

export default function PairingTable({ portfolio, labels }: Props) {
  const rows: PairingRow[] = toRows(portfolio, labels);
  // tested, hence not among the strategies left out with a reason, and yet without a pair
  const idle: string[] = labels.filter((_, k) => k > 0 && portfolio.rules[k]?.metrics && !portfolio.withFirst[k]);
  if (rows.length === 0 || (rows.length === 1 && idle.length === 0)) return null;
  if (rows.length === 1) return <Card title={TITLE}><p className="st-label">No pair to show: {labels[0]} or all the others never took a position on this period.</p></Card>;
  return (
    <Card title={TITLE}>
      <p className="st-label">
        Each line puts half of the capital in the first strategy and half in this one. Yes: a smaller drawdown, and a Sharpe at least as good.
        True on this period only: check the pair you like on another one.
      </p>
      <DataTable rows={rows} columns={COLUMNS} rowKey={rowKey} ariaLabel="With the first strategy" />
      {idle.length > 0 && <p className="st-label">Never in a position on this period, so not paired: {idle.join(', ')}.</p>}
    </Card>
  );
}

/** The first strategy alone, then the pairs, smallest drawdown first. */
function toRows({ rules, withFirst }: PortfolioResponse, labels: string[]): PairingRow[] {
  const alone = rules[0]?.metrics;
  if (!alone) return [];
  const pairs: PairingRow[] = withFirst.flatMap((metrics, k) => (metrics ? [{ label: labels[k]!, metrics, isSmoother: smoothsRisk(metrics, alone) }] : []));
  return [{ label: `${labels[0]}, alone`, metrics: alone, isSmoother: null }, ...pairs.sort((a, b) => a.metrics.maxDDPct - b.metrics.maxDDPct)];
}
