import { describe, expect, it } from 'vitest';
import type { TradeDto } from '../types';
import { toTradeMarkers } from './trade-markers';

const trade = (over: Partial<TradeDto>): TradeDto => ({
  side: 'LONG', entryTime: 100, entryPrice: 1, exitTime: 200, exitPrice: 2, returnPct: 5, ...over,
});

describe('toTradeMarkers', () => {
  it('returns no marker without trades', () => {
    expect(toTradeMarkers([])).toEqual([]);
  });

  it('marks a LONG entry below the curve with an up arrow', () => {
    const [entry] = toTradeMarkers([trade({ side: 'LONG' })]);
    expect(entry).toMatchObject({ time: 100, position: 'belowBar', shape: 'arrowUp', tone: 'accent', text: 'L' });
  });

  it('marks a SHORT entry above the curve with a down arrow', () => {
    const [entry] = toTradeMarkers([trade({ side: 'SHORT' })]);
    expect(entry).toMatchObject({ time: 100, position: 'aboveBar', shape: 'arrowDown', tone: 'muted', text: 'S' });
  });

  it('colours the exit by the sign of the return (zero counts as a win)', () => {
    const exits = toTradeMarkers([
      trade({ returnPct: 3 }),
      trade({ returnPct: 0, entryTime: 300, exitTime: 400 }),
      trade({ returnPct: -2, entryTime: 500, exitTime: 600 }),
    ]).filter((m) => m.shape === 'circle');
    expect(exits.map((m) => m.tone)).toEqual(['up', 'up', 'down']);
    expect(exits.map((m) => m.time)).toEqual([200, 400, 600]);
  });

  it('sorts markers by time, as lightweight-charts requires', () => {
    // an exit and the next entry on the same bar, then trades given out of order
    const times = toTradeMarkers([
      trade({ entryTime: 300, exitTime: 400 }),
      trade({ entryTime: 100, exitTime: 300 }),
    ]).map((m) => m.time);
    expect(times).toEqual([100, 300, 300, 400]);
  });
});
