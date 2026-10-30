import type { Meta, StoryObj } from '@storybook/react-vite';
import { ScoreBreakdown } from './ScoreBreakdown';

const meta = {
  title: 'Memecoin/ScoreBreakdown',
  component: ScoreBreakdown,
} satisfies Meta<typeof ScoreBreakdown>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    score: {
      total: 68, safety: 30, exit: 11, activity: 17, distribution: 10,
      reasons: ['412 acheteurs distincts sur 5 min'],
      risks: ['18 % achetés dans le slot de création'],
      missing_data: ['holders: Helius indisponible'],
    },
  },
};
