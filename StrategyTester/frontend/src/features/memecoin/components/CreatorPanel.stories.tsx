import type { Meta, StoryObj } from '@storybook/react-vite';
import { NEWCOMER, PROLIFIC } from '../utils/creator.fixtures';
import { CreatorPanel } from './CreatorPanel';

const meta = {
  title: 'Memecoin/CreatorPanel',
  component: CreatorPanel,
  args: { creator: PROLIFIC },
} satisfies Meta<typeof CreatorPanel>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Newcomer: Story = { args: { creator: NEWCOMER } };
