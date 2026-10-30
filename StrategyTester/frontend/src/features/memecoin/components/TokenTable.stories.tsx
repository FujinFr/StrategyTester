import type { Meta, StoryObj } from '@storybook/react-vite';
import { TokenTable } from './TokenTable';

const meta = {
  title: 'Memecoin/TokenTable',
  component: TokenTable,
} satisfies Meta<typeof TokenTable>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    tokens: [
      { mint: 'So1ana1111111111111111111111111111111111111', symbol: 'PEPE2', name: 'Pepe Two', status: 'paper_eligible', score: null, curveProgress: 0.41, ageSecs: 312, stale: false, mock: true },
      { mint: 'So1ana2222222222222222222222222222222222222', symbol: 'RUG', name: 'Totally Safe', status: 'rejected', score: null, curveProgress: 0.07, ageSecs: 64, stale: true, mock: true },
    ],
  },
};
