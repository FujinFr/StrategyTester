import type { Meta, StoryObj } from '@storybook/react-vite';
import { TweetVerdictBadge } from './TweetVerdictBadge';

const meta = {
  title: 'Memecoin/TweetVerdictBadge',
  component: TweetVerdictBadge,
} satisfies Meta<typeof TweetVerdictBadge>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Authentic: Story = { args: { verdict: 'authentic' } };
export const Doubtful: Story = { args: { verdict: 'doubtful' } };
export const FakeOrDeleted: Story = { args: { verdict: 'fake_or_deleted' } };
export const Unverifiable: Story = { args: { verdict: 'unverifiable' } };
