import type { Meta, StoryObj } from '@storybook/react-vite';
import { PortfolioSummary } from './PortfolioSummary';

const meta = {
  title: 'Memecoin/PortfolioSummary',
  component: PortfolioSummary,
} satisfies Meta<typeof PortfolioSummary>;
export default meta;

type Story = StoryObj<typeof meta>;

const base = {
  initialCapitalLamports: '10000000000', realizedPnlLamports: '-22000000', skippedPositions: 0,
  openPositions: 1, closedPositions: 12, unevaluablePositions: 2, unrealizedPnlLamports: null, maxDrawdownPct: null,
};
export const NoCurrentPriceYet: Story = { args: { portfolio: base } };
export const InProfit: Story = {
  args: { portfolio: { ...base, realizedPnlLamports: '1350000000', unrealizedPnlLamports: '42000000', maxDrawdownPct: 12.4 } },
};
export const UnreadablePositions: Story = { args: { portfolio: { ...base, skippedPositions: 3 } } };
