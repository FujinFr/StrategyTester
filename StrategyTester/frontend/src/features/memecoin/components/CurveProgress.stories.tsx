import type { Meta, StoryObj } from '@storybook/react-vite';
import { CurveProgress } from './CurveProgress';

const meta = {
  title: 'Memecoin/CurveProgress',
  component: CurveProgress,
} satisfies Meta<typeof CurveProgress>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Early: Story = { args: { progress: 0.08 } };
export const Half: Story = { args: { progress: 0.52 } };
export const NearMigration: Story = { args: { progress: 0.97 } };
