import type { Meta, StoryObj } from '@storybook/react-vite';
import type { UTCTimestamp } from 'lightweight-charts';
import { ReservesHistory } from './ReservesHistory';

const start = Date.UTC(2026, 11, 1, 10, 0) / 1000;
const points = Array.from({ length: 24 }, (_, i) => ({ time: (start + i * 3600) as UTCTimestamp, value: 0.5 + i * 0.4 + (i % 3) * 0.2 }));

const meta = {
  title: 'Memecoin/ReservesHistory',
  component: ReservesHistory,
  args: { points, isPending: false, error: null, isReady: true, hasMore: true, isFetchingMore: false, loadMore: () => undefined, resetKey: 'MINT1' },
} satisfies Meta<typeof ReservesHistory>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Loading: Story = { args: { points: [], isPending: true, isReady: false } };
export const Empty: Story = { args: { points: [], hasMore: false } };
export const Failed: Story = { args: { points: [], isReady: false, error: new Error('network') } };
