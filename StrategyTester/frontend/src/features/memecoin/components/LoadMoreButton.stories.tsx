import type { Meta, StoryObj } from '@storybook/react-vite';
import { LoadMoreButton } from './LoadMoreButton';

const meta = {
  title: 'Memecoin/LoadMoreButton',
  component: LoadMoreButton,
  args: { label: 'Charger plus', loading: false, onClick: () => undefined },
} satisfies Meta<typeof LoadMoreButton>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Loading: Story = { args: { loading: true } };
