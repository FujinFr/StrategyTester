import type { Meta, StoryObj } from '@storybook/react-vite';
import { TokenLinkCell } from './TokenLinkCell';

const meta = {
  title: 'Memecoin/TokenLinkCell',
  component: TokenLinkCell,
  args: { token: { mint: 'So11111111111111111111111111111111111111112', symbol: 'DOGE2', name: 'Doge Two' }, onSelect: () => undefined },
} satisfies Meta<typeof TokenLinkCell>;
export default meta;

export const Default: StoryObj<typeof meta> = {};
