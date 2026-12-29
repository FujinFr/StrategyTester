import type { Meta, StoryObj } from '@storybook/react-vite';
import { TweetVerificationTable } from './TweetVerificationTable';

const meta = {
  title: 'Memecoin/TweetVerificationTable',
  component: TweetVerificationTable,
} satisfies Meta<typeof TweetVerificationTable>;
export default meta;

type Story = StoryObj<typeof meta>;

const common = { mint: 'So11111111111111111111111111111111111111112', requestedAt: '2026-12-23T10:00:00.000Z' };

export const EveryState: Story = {
  args: {
    verifications: [
      { ...common, id: '1', tweetId: '1541815603606036480', account: 'wikipedia', author: 'Wikipedia', status: 'done', verdict: 'authentic', reasons: ['written by @Wikipedia, a trusted account', "gives the exact address of the token"], postedAt: '2022-06-28T16:07:40.105Z', checkedAt: '2026-12-23T10:00:02.000Z' },
      { ...common, id: '2', tweetId: '1541815603606036481', account: 'elonmusk', author: 'Wikipedia', status: 'pending', verdict: 'doubtful', reasons: ['announced as @elonmusk, written by @Wikipedia'], postedAt: '2022-06-28T16:07:40.105Z', checkedAt: '2026-12-23T09:40:00.000Z' },
      { ...common, id: '3', tweetId: '1541815603606036482', account: null, author: null, status: 'done', verdict: 'fake_or_deleted', reasons: ['tweet not found on X'], postedAt: '2022-06-28T16:07:40.105Z', checkedAt: '2026-12-23T10:00:03.000Z' },
      { ...common, id: '4', tweetId: '20', account: 'jack', author: null, status: 'pending', verdict: null, reasons: [], postedAt: null, checkedAt: null },
    ],
  },
};
export const Empty: Story = { args: { verifications: [] } };
