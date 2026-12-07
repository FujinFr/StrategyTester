import type { Meta, StoryObj } from '@storybook/react-vite';
import { Loader } from './Loader';

const meta: Meta<typeof Loader> = {
  title: 'Design system/feedback/Loader',
  component: Loader,
};
export default meta;
type Story = StoryObj<typeof Loader>;

export const Active: Story = { args: { active: true, label: 'Backtest en cours' } };
