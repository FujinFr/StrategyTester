import type { Meta, StoryObj } from '@storybook/react-vite';
import type { PerformanceDto } from '../types';
import { StrategyComparison } from './StrategyComparison';

const meta = {
  title: 'Memecoin/StrategyComparison',
  component: StrategyComparison,
} satisfies Meta<typeof StrategyComparison>;
export default meta;

type Story = StoryObj<typeof meta>;

const baseline: PerformanceDto = {
  computedAt: '2026-12-01T10:00:00.000Z', initialCapitalLamports: '10000000000', openPositions: 3, closedPositions: 240,
  graduatedPositions: 4, unpricedPositions: 11, unreadablePositions: 0, wins: 88, losses: 150, netPnlLamports: '-1250000000',
  winRateBps: 3666, expectancyLamports: '-5208333', profitFactorBps: 8200, maxDrawdownLamports: '1600000000', maxDrawdownBps: 1580,
  peakExposureLamports: '500000000', unresolvedLamports: '1500000000', isSampleTooSmall: false, minClosedPositions: 100,
};
const filtered: PerformanceDto = { ...baseline, closedPositions: 110, wins: 60, losses: 50, netPnlLamports: '220000000', winRateBps: 5454, expectancyLamports: '2000000' };

export const Both: Story = { args: { results: [{ strategy: 'baseline', performance: baseline }, { strategy: 'filtered', performance: filtered }] } };
export const OneOnly: Story = { args: { results: [{ strategy: 'baseline', performance: baseline }] } };
