import type { Meta, StoryObj } from '@storybook/react-vite';
import { PositionTable } from './PositionTable';

const meta = {
  title: 'Memecoin/PositionTable',
  component: PositionTable,
} satisfies Meta<typeof PositionTable>;
export default meta;

type Story = StoryObj<typeof meta>;

const common = { unevaluableReason: null, tokensQty: '3500000000', decisionReasons: [], entrySolLamports: '100000000' };
export const Default: Story = {
  args: {
    positions: [
      { ...common, id: 'p1', mint: 'So11111111111111111111111111111111111111112', strategy: 'baseline', status: 'closed', openedAt: '2026-12-01T10:00:05.000Z', closedAt: '2026-12-01T10:20:05.000Z', exitSolLamports: '150000000', exitReason: 'takeProfit' },
      { ...common, id: 'p2', mint: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', strategy: 'baseline', status: 'closed', openedAt: '2026-12-01T09:00:05.000Z', closedAt: '2026-12-01T09:04:05.000Z', exitSolLamports: '72000000', exitReason: 'stopLoss' },
      { ...common, id: 'p3', mint: 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL', strategy: 'baseline', status: 'open', openedAt: '2026-12-01T11:00:05.000Z', closedAt: null, exitSolLamports: null, exitReason: null },
      { ...common, id: 'p4', mint: 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr', strategy: 'baseline', status: 'unevaluable', openedAt: '2026-12-01T08:00:05.000Z', closedAt: null, exitSolLamports: null, exitReason: 'unevaluable' },
    ],
  },
};
export const Empty: Story = { args: { positions: [] } };
