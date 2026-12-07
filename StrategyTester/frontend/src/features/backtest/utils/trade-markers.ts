// Trades → chart markers: an arrow on each entry, a dot on each exit coloured by the result. Pure.
import type { UTCTimestamp } from 'lightweight-charts';
import type { TimeSeriesMarker } from '@/common/components';
import type { TradeDto } from '../types';

export function toTradeMarkers(trades: TradeDto[]): TimeSeriesMarker[] {
  return trades
    .flatMap((t) => [entryMarker(t), exitMarker(t)])
    .sort((a, b) => a.time - b.time);
}

function entryMarker(t: TradeDto): TimeSeriesMarker {
  const isShort = t.side === 'SHORT';
  return {
    time: t.entryTime as UTCTimestamp,
    position: isShort ? 'aboveBar' : 'belowBar',
    shape: isShort ? 'arrowDown' : 'arrowUp',
    tone: isShort ? 'muted' : 'accent',
    text: isShort ? 'S' : 'L',
  };
}

function exitMarker(t: TradeDto): TimeSeriesMarker {
  return {
    time: t.exitTime as UTCTimestamp,
    position: 'inBar',
    shape: 'circle',
    tone: t.returnPct >= 0 ? 'up' : 'down',
  };
}
