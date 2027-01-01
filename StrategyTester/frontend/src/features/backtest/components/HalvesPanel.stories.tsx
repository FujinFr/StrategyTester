import type { Meta, StoryObj } from '@storybook/react-vite';
import type { MarketRequest } from '../types';
import { splitInHalves, type Half, type HalfResult } from '../utils/halves';
import HalvesPanel from './HalvesPanel';

const market: MarketRequest = {
  coin: 'BTC', interval: '1d', initialCapital: 10_000, feeBps: 10, slippageBps: 0,
  beginTime: Date.UTC(2026, 0, 1) / 1000, endTime: Date.UTC(2027, 0, 1) / 1000,
};
const [first, second] = splitInHalves(market) as [Half, Half];
const tested = (half: Half, totalReturnPct: number, holdingPct: number): HalfResult => ({
  ...half, holdingPct, error: null,
  metrics: { totalReturnPct, cagrPct: 0, sharpe: totalReturnPct / 20, maxDDPct: 14, winRatePct: 45, profitFactor: 1.2, numTrades: 9 },
});

const meta = { title: 'Backtest/HalvesPanel', component: HalvesPanel } satisfies Meta<typeof HalvesPanel>;
export default meta;
type Story = StoryObj<typeof meta>;

export const EarnsOnBoth: Story = { args: { results: [tested(first, 14, 22), tested(second, 11, -8)] } };
/** All the gain comes from a rising market. */
export const OneLuckyHalf: Story = { args: { results: [tested(first, 48, 61), tested(second, -17, -12)] } };
export const HalfTooShort: Story = {
  args: { results: [{ ...first, metrics: null, holdingPct: null, error: 'Invalid rule: needs 200 candles, 181 given' }, tested(second, 11, -8)] },
};
