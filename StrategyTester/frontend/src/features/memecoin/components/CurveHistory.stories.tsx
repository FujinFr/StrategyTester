import type { Meta, StoryObj } from '@storybook/react-vite';
import type { UTCTimestamp } from 'lightweight-charts';
import { CurveHistory } from './CurveHistory';

const start = Date.UTC(2026, 11, 1, 10, 0) / 1000;
const series = (from: number, step: number) =>
  Array.from({ length: 24 }, (_, i) => ({ time: (start + i * 5) as UTCTimestamp, value: from + i * step + (i % 3) * step * 0.5 }));

const meta = {
  title: 'Memecoin/CurveHistory',
  component: CurveHistory,
  args: { prices: series(28, 0.6), reserves: series(0.5, 0.4), isPending: false, error: null, isReady: true, hasMore: true, isFetchingMore: false, loadMore: () => undefined, resetKey: 'MINT1' },
} satisfies Meta<typeof CurveHistory>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Loading: Story = { args: { prices: [], reserves: [], isPending: true, isReady: false } };
export const Empty: Story = { args: { prices: [], reserves: [], hasMore: false } };
export const Failed: Story = { args: { prices: [], reserves: [], isReady: false, error: new Error('network') } };
export const Falling: Story = { args: { prices: series(60, -1.2) } };
