// LuckPanel — could the same trades have ended badly? They are drawn again at random, and the range of results is shown.
import { useMemo } from 'react';
import { Card, StatStrip, StatTile } from '@/common/components';
import { formatNumber, formatPercent } from '@/common/utils/format';
import type { BacktestResponse } from '../types';
import { DRAWS, MIN_TRADES, measureLuck, type Luck } from '../utils/luck';

type Props = {
  result: BacktestResponse;
};

export default function LuckPanel({ result: { trades, metrics } }: Props) {
  const luck: Luck | null = useMemo(() => measureLuck(trades), [trades]);
  return (
    <Card title="Luck">
      {luck ? <Redraws luck={luck} totalReturnPct={metrics.totalReturnPct} /> : <p>{whyNotMeasured(trades.length)}</p>}
    </Card>
  );
}

function whyNotMeasured(count: number): string {
  return count < MIN_TRADES
    ? `Not measured: it takes at least ${MIN_TRADES} trades, and this backtest has ${count}.`
    : 'Not measured: the return of some trades cannot be used.';
}

function Redraws({ luck, totalReturnPct }: { luck: Luck; totalReturnPct: number }) {
  return (
    <div className="st-stack">
      <p>{`The same trades drawn again at random, ${formatNumber(DRAWS, 0)} times: how different could the result have been?`}</p>
      <StatStrip>
        <StatTile label="Redraws that lose money" value={formatPercent(luck.losingPct, 0)} />
        <StatTile label="Bad case" value={formatPercent(luck.badReturnPct)} delta={luck.badReturnPct} hint="1 in 20 is worse" />
        <StatTile label="Middle case" value={formatPercent(luck.medianReturnPct)} delta={luck.medianReturnPct} hint={`This backtest: ${formatPercent(totalReturnPct)}`} />
        <StatTile label="Good case" value={formatPercent(luck.goodReturnPct)} delta={luck.goodReturnPct} hint="1 in 20 is better" />
        <StatTile label="Drop to be ready for" value={formatPercent(luck.badDrawdownPct)} hint="1 in 20 is deeper" />
      </StatStrip>
      <p className="st-label">
        Assumes each trade is independent of the others, and that the future looks like these trades. Drops during a trade and funding are not counted.
      </p>
    </div>
  );
}
