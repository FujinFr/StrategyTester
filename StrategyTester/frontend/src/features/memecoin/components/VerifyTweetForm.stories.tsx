import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { VerifyTweetForm } from './VerifyTweetForm';

const meta = {
  title: 'Memecoin/VerifyTweetForm',
  component: VerifyTweetForm,
  args: { onSubmit: fn() },
} satisfies Meta<typeof VerifyTweetForm>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
