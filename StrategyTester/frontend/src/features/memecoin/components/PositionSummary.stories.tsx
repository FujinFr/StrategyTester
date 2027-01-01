import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router-dom';
import { PositionSummary } from './PositionSummary';

const meta = {
  title: 'Memecoin/PositionSummary',
  component: PositionSummary,
  decorators: [(Story) => <MemoryRouter><Story /></MemoryRouter>],
} satisfies Meta<typeof PositionSummary>;
export default meta;

type Story = StoryObj<typeof meta>;

const base = {
  unevaluableReason: null,
  id: 'p1', mint: 'So11111111111111111111111111111111111111112', strategy: 'filtered' as const, entrySolLamports: '100000000', tokensQty: '3500000000',
  openedAt: '2026-12-01T10:00:05.000Z', trades: [], decisionReasons: ['score 82', 'healthy curve'],
};
export const Closed: Story = {
  args: { position: { ...base, status: 'closed', closedAt: '2026-12-01T10:20:05.000Z', exitSolLamports: '150000000', exitReason: 'takeProfit' } },
};
export const Open: Story = {
  args: { position: { ...base, status: 'open', closedAt: null, exitSolLamports: null, exitReason: null } },
};
export const Unevaluable: Story = {
  args: { position: { ...base, status: 'unevaluable', closedAt: null, exitSolLamports: null, exitReason: 'unevaluable', unevaluableReason: 'staleCurve', decisionReasons: [] } },
};
