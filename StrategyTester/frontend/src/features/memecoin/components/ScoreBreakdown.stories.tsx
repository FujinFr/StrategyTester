import type { Meta, StoryObj } from '@storybook/react-vite';
import { SCORED } from '../utils/assessment.fixtures';
import { ScoreBreakdown } from './ScoreBreakdown';

const meta = {
  title: 'Memecoin/ScoreBreakdown',
  component: ScoreBreakdown,
} satisfies Meta<typeof ScoreBreakdown>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { score: SCORED.score! } };
