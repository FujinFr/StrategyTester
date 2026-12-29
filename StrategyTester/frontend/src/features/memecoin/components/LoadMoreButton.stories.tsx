import type { Meta, StoryObj } from '@storybook/react-vite';
import { LoadMoreButton } from './LoadMoreButton';

const meta = {
  title: 'Memecoin/LoadMoreButton',
  component: LoadMoreButton,
  args: { label: 'Load more', loading: false, hasMore: true, endMessage: 'Everything is loaded.', onClick: () => undefined },
} satisfies Meta<typeof LoadMoreButton>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Loading: Story = { args: { loading: true } };
/** Last page of a list that fit in one page: nothing to show or announce. */
export const NoMore: Story = { args: { hasMore: false } };
