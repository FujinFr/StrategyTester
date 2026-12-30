import type { Meta, StoryObj } from '@storybook/react-vite';
import type { BacktestResponse, EquityPoint } from '../types';
import ConsistencyPanel from './ConsistencyPanel';

const DAY = 86_400;
const START = Date.UTC(2024, 2, 12) / 1000;
/** 600 days of a made-up account: a slow rise with waves. */
const equity: EquityPoint[] = Array.from({ length: 600 }, (_, i) => (
  { time: START + i * DAY, equity: 10_000 * (1 + i / 2000 + Math.sin(i / 40) / 8) }
));
const result: BacktestResponse = {
  metrics: { totalReturnPct: 33.9, cagrPct: 19.4, sharpe: 1.1, maxDDPct: 18, winRatePct: 50, profitFactor: 1.8, numTrades: 2 },
  equity,
  trades: [
    { side: 'LONG', entryTime: START + 10 * DAY, entryPrice: 100, exitTime: START + 200 * DAY, exitPrice: 140, returnPct: 40 },
    { side: 'SHORT', entryTime: START + 300 * DAY, entryPrice: 100, exitTime: START + 400 * DAY, exitPrice: 104.4, returnPct: -4.4 },
  ],
};

const meta = { title: 'Backtest/ConsistencyPanel', component: ConsistencyPanel } satisfies Meta<typeof ConsistencyPanel>;
export default meta;
type Story = StoryObj<typeof meta>;

export const TwoYears: Story = { args: { result } };
export const NoTrade: Story = { args: { result: { ...result, equity: equity.map((p) => ({ ...p, equity: 10_000 })), trades: [], metrics: { ...result.metrics, totalReturnPct: 0 } } } };
