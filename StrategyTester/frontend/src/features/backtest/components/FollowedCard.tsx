// FollowedCard — one followed strategy: where it stands now, and what it did since the first day.
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { Button, Card, ErrorMessage, Loader, StatStrip, StatTile } from '@/common/components';
import type { ErrorDescription } from '@/common/api/describe-http-error';
import { HttpError } from '@/common/api/http';
import { formatInstant, formatNumber, formatPercent, formatPrice, formatUtc } from '@/common/utils/format';
import { followRule } from '../api/client';
import type { FollowResponse, OpenPosition, TradeDto } from '../types';
import { describeBacktestError } from '../utils/describe-backtest-error';
import { toFollowRequest, type Followed } from '../utils/followed';
import EquityChart from './EquityChart';
import TradeTable from './TradeTable';

/** Listed in the table: an entry from before the first day has no place on the curve. */
const NO_TRADES: TradeDto[] = [];
const REFRESH_MS = 5 * 60_000;

type Props = {
  followed: Followed;
  onStop: () => void;
};

export default function FollowedCard({ followed, onStop }: Props) {
  const { name, market, since }: Followed = followed;
  const reading: UseQueryResult<FollowResponse> = useQuery({
    queryKey: ['backtest', 'followed', market, followed.rule, since],
    queryFn: () => followRule(toFollowRequest(followed)),
    staleTime: REFRESH_MS,
    // a strategy that was refused will be refused again: the same request for the same days
    refetchInterval: ({ state }) => (state.error instanceof HttpError && state.error.status === 400 ? false : REFRESH_MS),
  });
  const error: ErrorDescription | null = reading.error && describeBacktestError(reading.error);
  return (
    <Card title={`${name} on ${market.coin}`}>
      <div className="st-stack">
        <p className="st-label">Followed since {formatInstant(since)}, {market.interval} candles, fees {market.feeBps} bps{market.slippageBps > 0 && `, slippage ${market.slippageBps} bps`}.</p>
        <Loader active={reading.isPending} label={`Reading ${name}`} />
        <ErrorMessage title={error?.title} message={error?.detail} />
        {reading.data && <Standing report={reading.data} readAt={reading.dataUpdatedAt} />}
        <div><Button variant="ghost" onClick={onStop}>Stop following<span className="st-sr-only">{` ${name} on ${market.coin}`}</span></Button></div>
      </div>
    </Card>
  );
}

function Standing({ report, readAt }: { report: FollowResponse; readAt: number }) {
  const { position, price, returnPct, holdingPct, trades, equity, holdingEquity }: FollowResponse = report;
  return (
    <>
      <p><strong>{describePosition(position)}</strong></p>
      <StatStrip>
        <StatTile label="Since you follow it" value={formatPercent(returnPct)} delta={returnPct} hint={`Holding: ${formatPercent(holdingPct)}`} />
        <StatTile label="Trades closed since" value={formatNumber(trades.length, 0)} />
        <StatTile label="Price now" value={formatPrice(price)} hint={`Read on ${formatInstant(new Date(readAt).toISOString())}`} />
      </StatStrip>
      {/* under three points, a line says nothing that the figures do not */}
      {equity.length > 2 && <div><EquityChart equity={equity} trades={NO_TRADES} holdingEquity={holdingEquity} /></div>}
      {trades.length > 0 && <TradeTable trades={trades} />}
    </>
  );
}

function describePosition(position: OpenPosition | null): string {
  if (position === null) return 'Out of the market: it waits for its conditions.';
  const { side, entryPrice, entryTime, returnPct }: OpenPosition = position;
  return `${side === 'SHORT' ? 'Short' : 'Long'} since ${formatUtc(entryTime * 1000)} UTC at ${formatPrice(entryPrice)}: ${formatPercent(returnPct)} if closed now.`;
}
