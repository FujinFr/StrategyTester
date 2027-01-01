import type { Meta, StoryObj } from '@storybook/react-vite';
import type { BacktestResponse } from '../types';
import LuckPanel from './LuckPanel';

const DAY = 86_400;
const START = Date.UTC(2024, 2, 12) / 1000;
const result = (returns: number[]): BacktestResponse => ({
  metrics: {
    totalReturnPct: (returns.reduce((growth, r) => growth * (1 + r / 100), 1) - 1) * 100,
    cagrPct: 10, sharpe: 1, maxDDPct: 12, winRatePct: 50, profitFactor: 1.5, numTrades: returns.length,
  },
  equity: [],
  trades: returns.map((returnPct, i) => (
    { side: 'LONG', entryTime: START + i * 10 * DAY, entryPrice: 100, exitTime: START + (i * 10 + 6) * DAY, exitPrice: 100 + returnPct, returnPct }
  )),
});

const meta = { title: 'Backtest/LuckPanel', component: LuckPanel } satisfies Meta<typeof LuckPanel>;
export default meta;
type Story = StoryObj<typeof meta>;

export const RegularGains: Story = { args: { result: result(Array.from({ length: 40 }, (_, i) => (i % 3 === 0 ? -3 : 4))) } };
export const OneLuckyTrade: Story = { args: { result: result([60, ...Array<number>(24).fill(-1)]) } };
export const TooFewTrades: Story = { args: { result: result([5, -2, 8]) } };
