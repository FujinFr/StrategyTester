import type { Meta, StoryObj } from '@storybook/react-vite';
import { PURCHASE, UNCLASSIFIED, UNKNOWN_TOKEN } from '../utils/wallet-trades.fixtures';
import { WalletTradeTable } from './WalletTradeTable';

const meta = {
  title: 'Memecoin/WalletTradeTable',
  component: WalletTradeTable,
  args: { onSelect: () => undefined },
} satisfies Meta<typeof WalletTradeTable>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { trades: [PURCHASE, UNKNOWN_TOKEN, UNCLASSIFIED] } };
export const Empty: Story = { args: { trades: [] } };
