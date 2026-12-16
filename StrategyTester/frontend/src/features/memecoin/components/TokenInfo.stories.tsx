import type { Meta, StoryObj } from '@storybook/react-vite';
import { TokenInfo } from './TokenInfo';

const meta = {
  title: 'Memecoin/TokenInfo',
  component: TokenInfo,
} satisfies Meta<typeof TokenInfo>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    token: {
      mint: 'So11111111111111111111111111111111111111112', symbol: 'PEPE2', name: 'Pepe Two',
      creator: 'Cr3at0r1111111111111111111111111111111111111', createdAt: '2026-12-01T10:15:00.000Z', status: 'watched',
    },
  },
};
