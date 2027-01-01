// ConsistencyPanel — is the result regular, or due to one lucky month or trade? Four figures, then the return of every month.
import { useMemo } from 'react';
import { Badge, Card, DataTable, StatStrip, StatTile, type DataTableColumn } from '@/common/components';
import { NOT_A_NUMBER, formatNumber, formatPercent } from '@/common/utils/format';
import type { BacktestResponse } from '../types';
import { returnsByYear, summarizeConsistency, type Consistency, type YearReturns } from '../utils/consistency';

type Props = {
  result: BacktestResponse;
};

export default function ConsistencyPanel({ result }: Props) {
  const years: YearReturns[] = useMemo(() => returnsByYear(result.equity), [result]);
  const summary: Consistency = useMemo(() => summarizeConsistency(result, years), [result, years]);
  return (
    <Card title="Consistency">
      <div className="st-stack">
        <StatStrip>
          <StatTile label="Winning months" value={`${summary.winningMonths} of ${summary.testedMonths}`} />
          <StatTile
            label="Without the best trade"
            value={formatPercent(summary.withoutBestTradePct ?? NaN)}
            delta={summary.withoutBestTradePct ?? undefined}
            hint="Estimated return had it been missed"
          />
          <StatTile label="Time in the market" value={formatPercent(summary.timeInMarketPct ?? NaN, 0)} />
          <StatTile label="Longest drawdown" value={daysLabel(summary.longestDrawdownDays)} hint="Time below an earlier high" />
        </StatStrip>
        <DataTable rows={years} columns={COLUMNS} rowKey={(y) => String(y.year)} ariaLabel="Return by month" />
        <p className="st-label">Months in UTC. The first and the last may be incomplete.</p>
      </div>
    </Card>
  );
}

function daysLabel(days: number): string {
  const text: string = formatNumber(days, 0);
  return `${text} ${text === '1' ? 'day' : 'days'}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const COLUMNS: DataTableColumn<YearReturns>[] = [
  { id: 'year', header: 'Year', mono: true, cell: (y) => y.year },
  // before the months: the table scrolls on a narrow screen, and the total must stay in sight
  { id: 'total', header: 'Total', align: 'right', mono: true, cell: (y) => <Return pct={y.totalPct} /> },
  ...MONTHS.map((header, month): DataTableColumn<YearReturns> => (
    { id: header, header, align: 'right', mono: true, cell: (y) => <Return pct={y.months[month] ?? null} /> }
  )),
];

function Return({ pct }: { pct: number | null }) {
  if (pct === null) return NOT_A_NUMBER;
  const tone = pct === 0 ? 'neutral' : pct > 0 ? 'up' : 'down';
  return <Badge tone={tone}>{formatPercent(pct, 1)}</Badge>;
}
