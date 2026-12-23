import type { Meta, StoryObj } from '@storybook/react-vite';
import { PerformanceSummary } from './PerformanceSummary';

const meta = {
  title: 'Memecoin/PerformanceSummary',
  component: PerformanceSummary,
} satisfies Meta<typeof PerformanceSummary>;
export default meta;

type Story = StoryObj<typeof meta>;

const base = {
  computedAt: '2026-12-01T10:00:00.000Z', initialCapitalLamports: '10000000000', openPositions: 3, closedPositions: 240,
  graduatedPositions: 4, unpricedPositions: 11, unreadablePositions: 0, wins: 88, losses: 150, netPnlLamports: '-1250000000',
  winRateBps: 3666, expectancyLamports: '-5208333', profitFactorBps: 8200, maxDrawdownLamports: '1600000000', maxDrawdownBps: 1580,
  peakExposureLamports: '500000000', unresolvedLamports: '1500000000', isSampleTooSmall: false, minClosedPositions: 100,
};
export const Losing: Story = { args: { performance: base } };
export const SampleTooSmall: Story = { args: { performance: { ...base, closedPositions: 12, isSampleTooSmall: true } } };
export const NothingClosedYet: Story = {
  args: {
    performance: {
      ...base, closedPositions: 0, wins: 0, losses: 0, netPnlLamports: '0', winRateBps: null, expectancyLamports: null, profitFactorBps: null,
      maxDrawdownLamports: '0', maxDrawdownBps: 0, isSampleTooSmall: true,
    },
  },
};
export const UnreadablePositions: Story = { args: { performance: { ...base, unreadablePositions: 2 } } };
