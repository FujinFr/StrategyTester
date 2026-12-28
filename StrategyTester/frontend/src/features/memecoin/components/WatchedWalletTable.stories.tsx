import type { Meta, StoryObj } from '@storybook/react-vite';
import { WatchedWalletTable } from './WatchedWalletTable';

const meta = {
  title: 'Memecoin/WatchedWalletTable',
  component: WatchedWalletTable,
} satisfies Meta<typeof WatchedWalletTable>;
export default meta;

type Story = StoryObj<typeof meta>;

export const ActiveAndRemoved: Story = {
  args: {
    wallets: [
      { address: 'So11111111111111111111111111111111111111112', active: true, createdAt: '2026-12-20T10:00:00.000Z', deactivatedAt: null },
      { address: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU', active: false, createdAt: '2026-12-18T10:00:00.000Z', deactivatedAt: '2026-12-21T09:30:00.000Z' },
    ],
  },
};
export const Empty: Story = { args: { wallets: [] } };
