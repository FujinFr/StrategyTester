import type { Meta, StoryObj } from '@storybook/react-vite';
import type { BacktestResponse } from '../types';
import ReadingPanel from './ReadingPanel';

const metrics = { totalReturnPct: 26.76, cagrPct: 26.87, sharpe: 0.74, maxDDPct: 34.08, winRatePct: 41.67, profitFactor: 1.46, numTrades: 2 };
const equity = [{ time: 1_767_225_600, equity: 10_000 }, { time: 1_798_761_600, equity: 12_676 }];
const result: BacktestResponse = {
  metrics,
  equity,
  trades: [
    { side: 'SHORT', entryTime: 1_767_225_600, entryPrice: 82_211, exitTime: 1_775_000_000, exitPrice: 49_992, returnPct: 39.03 },
    { side: 'LONG', entryTime: 1_775_000_000, entryPrice: 86_662, exitTime: 1_798_761_600, exitPrice: 79_010, returnPct: -8.82 },
  ],
  buyAndHold: { metrics: { ...metrics, totalReturnPct: -44.56, maxDDPct: 55.59 }, equity },
};

const meta = { title: 'Backtest/ReadingPanel', component: ReadingPanel, args: { result } } satisfies Meta<typeof ReadingPanel>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const NeverTraded: Story = { args: { result: { ...result, trades: [], metrics: { ...metrics, numTrades: 0 } } } };
