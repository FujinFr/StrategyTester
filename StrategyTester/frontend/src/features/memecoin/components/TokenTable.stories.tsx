import type { Meta, StoryObj } from '@storybook/react-vite';
import { TokenTable } from './TokenTable';

const meta = {
  title: 'Memecoin/TokenTable',
  component: TokenTable,
  args: { tokens: [], now: Date.parse('2026-12-01T10:15:42.000Z') },
} satisfies Meta<typeof TokenTable>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    tokens: [
      { mint: 'So11111111111111111111111111111111111111112', symbol: 'PEPE2', name: 'Pepe Two', creator: 'Cr3at0r1111111111111111111111111111111111111', createdAt: '2026-12-01T10:15:00.000Z', status: 'paper_eligible' },
      { mint: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', symbol: 'RUG', name: 'Totally Safe', creator: 'Cr3at0r2222222222222222222222222222222222222', createdAt: '2026-12-01T09:02:00.000Z', status: 'rejected' },
      { mint: 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL', symbol: 'MAYBE', name: 'Not Sure Yet', creator: 'Cr3at0r3333333333333333333333333333333333333', createdAt: '2026-12-01T08:40:00.000Z', status: 'quarantined' },
    ],
  },
};
export const Empty: Story = {};
