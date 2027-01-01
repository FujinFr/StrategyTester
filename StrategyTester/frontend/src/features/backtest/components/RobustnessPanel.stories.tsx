import type { Meta, StoryObj } from '@storybook/react-vite';
import type { Rule } from '../types';
import type { VariantResult } from '../utils/robustness';
import RobustnessPanel from './RobustnessPanel';

const rule: Rule = { version: 1, long: { type: 'gt', left: { type: 'field', name: 'close' }, right: { type: 'sma', period: 20 } } };
const tested = (changePct: number, totalReturnPct: number): VariantResult => ({
  changePct, rule, error: null,
  metrics: { totalReturnPct, cagrPct: 0, sharpe: totalReturnPct / 20, maxDDPct: 14, winRatePct: 45, profitFactor: 1.2, numTrades: 18 },
});

const meta = {
  title: 'Backtest/RobustnessPanel',
  component: RobustnessPanel,
  args: { market: { coin: 'BTC', interval: '1d', initialCapital: 10_000, feeBps: 10, slippageBps: 0, beginTime: 0, endTime: 1 } },
} satisfies Meta<typeof RobustnessPanel>;
export default meta;
type Story = StoryObj<typeof meta>;

/** One lucky setting. */
export const Fragile: Story = {
  args: { results: [tested(-30, -12), tested(-20, -6), tested(-10, 3), tested(0, 48), tested(10, 1), tested(20, -9), { changePct: 30, rule, metrics: null, error: 'history too short' }] },
};
export const Solid: Story = { args: { results: [tested(-20, 21), tested(-10, 26), tested(0, 28), tested(10, 25), tested(20, 19)] } };
