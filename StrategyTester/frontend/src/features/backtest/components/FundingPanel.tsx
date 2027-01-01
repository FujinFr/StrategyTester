// FundingPanel — what the funding of the perp changes: apart from the other figures, which do not count it.
import { Card, StatStrip, StatTile } from '@/common/components';
import { formatNumber, formatPercent } from '@/common/utils/format';
import type { Funding } from '../types';

export default function FundingPanel({ funding }: { funding: Funding }) {
  if (funding.error !== null) {
    return <Card title="Funding"><p>Not counted in this report. {funding.error}</p></Card>;
  }
  const { strategy, buyAndHold } = funding;
  return (
    <Card title="Funding">
      <div className="st-stack">
        <StatStrip>
          <StatTile
            label="Return after funding"
            value={formatPercent(strategy.totalReturnPct)}
            delta={strategy.totalReturnPct}
            hint={`Holding: ${formatPercent(buyAndHold.totalReturnPct)}`}
          />
          <StatTile label={wordFor(strategy.paid)} value={formatNumber(Math.abs(strategy.paid))} hint={`Holding: ${describe(buyAndHold.paid)}`} />
        </StatStrip>
        <p className="st-label">
          On a perpetual contract, longs and shorts pay each other every hour. Estimated from the rates of Hyperliquid. The other figures of this report do not count it.
        </p>
      </div>
    </Card>
  );
}

function wordFor(paid: number): string {
  return paid < 0 ? 'Funding received' : 'Funding paid';
}

function describe(paid: number): string {
  return `${formatNumber(Math.abs(paid))} ${paid < 0 ? 'received' : 'paid'}`;
}
