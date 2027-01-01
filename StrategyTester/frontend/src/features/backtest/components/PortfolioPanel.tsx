// PortfolioPanel — the rules together (figures, curve), then each one alone, then how much they move together.
import { Alert, Stack } from '@mui/material';
import { Card, DataTable, StatStrip, StatTile, type DataTableColumn } from '@/common/components';
import { formatNumber, formatPercent } from '@/common/utils/format';
import type { MarketRequest, PortfolioResponse, Rule, RuleResult, TradeDto } from '../types';
import { averageCorrelation, averageDrawdown, UNNAMED_RULE } from '../utils/portfolio';
import EquityChart from './EquityChart';
import { metricColumns } from './metric-columns';
import PairingTable from './PairingTable';

type Props = {
  portfolio: PortfolioResponse;
  /** The rules of the request, in its order: the answer has no names. */
  rules: Rule[];
  /** The market of the request: the form may have changed since. */
  market: MarketRequest;
};

/** `label` = "1. Name": the number is also the header of its correlation column. */
type RuleRow = RuleResult & { label: string; correlations: (number | null)[] };

const RULE_COLUMN: DataTableColumn<RuleRow> = { id: 'rule', header: 'Strategy', cell: ({ label }) => <strong>{label}</strong> };
const RESULT_COLUMNS: DataTableColumn<RuleRow>[] = [RULE_COLUMN, ...metricColumns<RuleRow>()];
const rowKey = ({ label }: RuleRow): string => label;
/** A portfolio has no trades of its own; constant, so that the chart does not redraw its markers. */
const NO_TRADES: TradeDto[] = [];

export default function PortfolioPanel({ portfolio, rules, market }: Props) {
  const { combined, correlations, buyAndHold }: PortfolioResponse = portfolio;
  const rows: RuleRow[] = portfolio.rules.map((result, index) => ({
    ...result, label: `${index + 1}. ${rules[index]?.name ?? UNNAMED_RULE}`, correlations: correlations[index] ?? [],
  }));
  const labels: string[] = rows.map(({ label }) => label);
  const failed: RuleRow[] = rows.filter(({ error }) => error !== null);
  return (
    <Stack spacing={2}>
      {combined && (
        <>
          <StatStrip>
            <StatTile label="Return together" value={formatPercent(combined.metrics.totalReturnPct)} delta={combined.metrics.totalReturnPct} hint={buyAndHold ? `Holding: ${formatPercent(buyAndHold.metrics.totalReturnPct)}` : undefined} />
            <StatTile label="Max drawdown together" value={formatPercent(combined.metrics.maxDDPct)} hint={`Alone, on average: ${formatPercent(averageDrawdown(portfolio.rules))}`} />
            <StatTile label="Sharpe together" value={formatNumber(combined.metrics.sharpe)} />
            <StatTile label="Average correlation" value={formatNumber(averageCorrelation(correlations))} hint="1: they move together, 0: unrelated, -1: opposite" />
            <StatTile label="Strategies tested" value={`${rows.length - failed.length} of ${rows.length}`} />
          </StatStrip>
          <Card title={`Capital on ${market.coin} (${market.interval} candles), split equally at the start`}>
            <EquityChart equity={combined.equity} trades={NO_TRADES} buyAndHold={buyAndHold ?? undefined} line="These strategies" />
          </Card>
          <Alert severity="warning">
            Strategies that were barely correlated can still fall together tomorrow, above all when the whole market drops. Those rarely
            in a position also look less related than they are.
          </Alert>
        </>
      )}
      <Card title="Each strategy alone">
        <DataTable rows={rows} columns={RESULT_COLUMNS} rowKey={rowKey} ariaLabel="Result by strategy" />
      </Card>
      <PairingTable portfolio={portfolio} labels={labels} />
      {failed.length > 0 && (
        <Card title="Strategies left out">
          <ul>{failed.map(({ label, error }) => <li key={label}><strong>{label}</strong>: {error}</li>)}</ul>
        </Card>
      )}
      {combined && (
        <Card title="Correlation of the returns, candle by candle">
          <DataTable rows={rows} columns={[RULE_COLUMN, ...rows.map((_, index) => correlationColumn(index))]} rowKey={rowKey} ariaLabel="Correlations" />
        </Card>
      )}
    </Stack>
  );
}

function correlationColumn(index: number): DataTableColumn<RuleRow> {
  return {
    id: `rule-${index + 1}`, header: String(index + 1), align: 'right', mono: true,
    cell: ({ correlations }) => formatNumber(correlations[index] ?? NaN),
  };
}
