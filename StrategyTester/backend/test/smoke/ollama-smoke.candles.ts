// Frozen candles of the Ollama smoke test (no Hyperliquid, no network): 600 daily bars with a trend, two cycles,
// a seeded noise and a volume that follows the moves, so that every indicator of the corpus (SAR, MFI, OBV, A/D...)
// moves and flips. Deterministic: the same bars on every run, so two runs only differ by what the AI answered.
import type { ICandle } from '../../src/market-data/interfaces/candle.interface';

const BARS = 600;
const FIRST_BAR_TIME = 1577836800; // 2020-01-01, in seconds
const DAY = 86_400;

/** Small seeded generator (LCG, Numerical Recipes constants): reproducible noise in [-1, 1[. */
function seededNoise(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 31 - 1;
  };
}

export function smokeCandles(): ICandle[] {
  const noise = seededNoise(42);
  const candles: ICandle[] = [];
  let previousClose = 100;
  for (let k = 0; k < BARS; k++) {
    const close = Math.max(5, 100 + 0.08 * k + 12 * Math.sin(k / 17) + 6 * Math.sin(k / 5.3) + 2 * noise());
    const open = previousClose;
    const high = Math.max(open, close) + 0.5 + Math.abs(noise());
    const low = Math.min(open, close) - 0.5 - Math.abs(noise());
    const volume = 1000 + 400 * Math.abs(close - open) + 150 * (noise() + 1);
    candles.push({ time: FIRST_BAR_TIME + k * DAY, open, high, low, close, volume });
    previousClose = close;
  }
  return candles;
}
