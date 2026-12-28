import type { Meta, StoryObj } from '@storybook/react-vite';
import { CurveSnapshotPanel } from './CurveSnapshotPanel';

const meta = {
  title: 'Memecoin/CurveSnapshotPanel',
  component: CurveSnapshotPanel,
  args: { checkedAt: Date.UTC(2026, 11, 1, 10, 20, 4) },
} satisfies Meta<typeof CurveSnapshotPanel>;
export default meta;

type Story = StoryObj<typeof meta>;

export const InProgress: Story = {
  args: {
    snapshot: {
      capturedAt: '2026-12-01T10:20:00.000Z', virtualSolReserves: '30000000000', virtualTokenReserves: '1073000000000000',
      realSolReserves: '21300000', realTokenReserves: '793100000000000', isCurveComplete: false,
    },
  },
};
/** u64 max everywhere: the display must lose nothing. */
export const HugeAmounts: Story = {
  args: {
    snapshot: {
      capturedAt: '2026-12-01T10:20:00.000Z', virtualSolReserves: '18446744073709551615', virtualTokenReserves: '18446744073709551615',
      realSolReserves: '9007199254740993', realTokenReserves: '9007199254740993', isCurveComplete: true,
    },
  },
};
export const NoSnapshot: Story = { args: { snapshot: null } };
export const Old: Story = { args: { ...InProgress.args, checkedAt: Date.UTC(2026, 11, 1, 10, 35) } };
