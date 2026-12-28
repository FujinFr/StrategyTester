// PortfolioPanel — the rules together (figures, curve), then each one alone, then how much they move together.
import { Alert, Stack } from '@mui/material';
import { Card, DataTable, StatTile, type DataTableColumn } from '@/common/components';
import { formatNumber, formatPercent } from '@/common/utils/format';
import type { MarketRequest, PortfolioResponse, Rule, RuleResult, TradeDto } from '../types';
import { averageCorrelation, averageDrawdown, UNNAMED_RULE } from '../utils/portfolio';
import EquityChart from './EquityChart';
import { metricColumns } from './metric-columns';

type Props = {
  portfolio: PortfolioResponse;
  /** The rules of the request, in its order: the answer has no names. */
  rules: Rule[];
  /** The market of the request: the form may have changed since. */
  market: MarketRequest;
};

/** `label` = "1. Name": the number is also the header of its correlation column. */
type RuleRow = RuleResult & { label: string; correlations: (number | null)[] };

const RULE_COLUMN: DataTableColumn<RuleRow> = { id: 'rule', header: 'Stratégie', cell: ({ label }) => <strong>{label}</strong> };
const RESULT_COLUMNS: DataTableColumn<RuleRow>[] = [RULE_COLUMN, ...metricColumns<RuleRow>()];
const rowKey = ({ label }: RuleRow): string => label;
/** A portfolio has no trades of its own; constant, so that the chart does not redraw its markers. */
const NO_TRADES: TradeDto[] = [];

export default function PortfolioPanel({ portfolio, rules, market }: Props) {
  const { combined, correlations }: PortfolioResponse = portfolio;
  const rows: RuleRow[] = portfolio.rules.map((result, index) => ({
    ...result, label: `${index + 1}. ${rules[index]?.name ?? UNNAMED_RULE}`, correlations: correlations[index] ?? [],
  }));
  const failed: RuleRow[] = rows.filter(({ error }) => error !== null);
  return (
    <Stack spacing={2}>
      {combined && (
        <>
          <div className="st-grid">
            <StatTile label="Rendement ensemble" value={formatPercent(combined.metrics.totalReturnPct)} delta={combined.metrics.totalReturnPct} />
            <StatTile label="Max drawdown ensemble" value={formatPercent(combined.metrics.maxDDPct)} hint={`Seules, en moyenne : ${formatPercent(averageDrawdown(portfolio.rules))}`} />
            <StatTile label="Sharpe ensemble" value={formatNumber(combined.metrics.sharpe)} />
            <StatTile label="Corrélation moyenne" value={formatNumber(averageCorrelation(correlations))} hint="1 : elles bougent ensemble · 0 : sans lien · −1 : à l'opposé" />
            <StatTile label="Stratégies testées" value={`${rows.length - failed.length} sur ${rows.length}`} />
          </div>
          <Card title={`Courbe du capital sur ${market.coin} (bougies ${market.interval}), réparti à parts égales au départ`}>
            <EquityChart equity={combined.equity} trades={NO_TRADES} />
          </Card>
          <Alert severity="warning">
            Des stratégies peu corrélées sur le passé peuvent chuter ensemble demain, surtout quand tout le marché tombe. Celles qui sont
            rarement en position paraissent aussi moins liées qu'elles ne le sont.
          </Alert>
        </>
      )}
      <Card title="Chaque stratégie seule">
        <DataTable rows={rows} columns={RESULT_COLUMNS} rowKey={rowKey} ariaLabel="Résultat par stratégie" />
      </Card>
      {failed.length > 0 && (
        <Card title="Stratégies écartées de l'ensemble">
          <ul>{failed.map(({ label, error }) => <li key={label}><strong>{label}</strong> : {error}</li>)}</ul>
        </Card>
      )}
      {combined && (
        <Card title="Corrélation des rendements par bougie">
          <DataTable rows={rows} columns={[RULE_COLUMN, ...rows.map((_, index) => correlationColumn(index))]} rowKey={rowKey} ariaLabel="Corrélations" />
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
