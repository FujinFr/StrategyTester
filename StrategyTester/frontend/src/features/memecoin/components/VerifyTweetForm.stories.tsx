import type { Meta, StoryObj } from '@storybook/react-vite';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { VerifyTweetForm } from './VerifyTweetForm';

const meta = {
  title: 'Memecoin/VerifyTweetForm',
  component: VerifyTweetForm,
  args: { mint: 'So11111111111111111111111111111111111111112' },
  decorators: [(Story) => <QueryClientProvider client={new QueryClient()}><Story /></QueryClientProvider>],
} satisfies Meta<typeof VerifyTweetForm>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
