import type { Meta, StoryObj } from '@storybook/react-vite';
import { REJECTED, SCORED } from '../utils/assessment.fixtures';
import { AssessmentPanel } from './AssessmentPanel';

const meta = {
  title: 'Memecoin/AssessmentPanel',
  component: AssessmentPanel,
} satisfies Meta<typeof AssessmentPanel>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Scored: Story = { args: { assessment: SCORED } };
export const Rejected: Story = { args: { assessment: REJECTED } };
export const NotYet: Story = { args: { assessment: null } };
