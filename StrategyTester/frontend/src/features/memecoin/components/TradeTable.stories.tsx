import type { Meta, StoryObj } from '@storybook/react-vite';
import { TradeTable } from './TradeTable';

const meta = {
  title: 'Memecoin/TradeTable',
  component: TradeTable,
} satisfies Meta<typeof TradeTable>;
export default meta;

type Story = StoryObj<typeof meta>;

export const EntryAndExit: Story = {
  args: {
    trades: [
      { id: 't1', side: 'buy', at: '2026-12-01T10:00:05.000Z', solLamports: '100000000', tokens: '3500000000', curveSnapshotAt: '2026-12-01T10:00:03.000Z', reasons: ['signal', 'score 82'] },
      { id: 't2', side: 'sell', at: '2026-12-01T10:20:05.000Z', solLamports: '150000000', tokens: '3500000000', curveSnapshotAt: '2026-12-01T10:20:01.000Z', reasons: ['take profit'] },
    ],
  },
};
export const Empty: Story = { args: { trades: [] } };
