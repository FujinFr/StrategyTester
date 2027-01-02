import type { Meta, StoryObj } from '@storybook/react-vite';
import type { OpenInterestPoint } from '../types';
import OpenInterestPanel from './OpenInterestPanel';

const meta = { title: 'Backtest/OpenInterestPanel', component: OpenInterestPanel } satisfies Meta<typeof OpenInterestPanel>;
export default meta;
type Story = StoryObj<typeof meta>;

const points: OpenInterestPoint[] = Array.from({ length: 24 * 14 }, (_, hour) => ({
  time: 1_798_761_600 + hour * 3_600,
  coins: 30_000 * (1 + hour / 900 + 0.04 * Math.sin(hour / 9)),
  markPrice: 87_000 * (1 - hour / 2_500 + 0.03 * Math.sin(hour / 17)),
}));

export const TwoWeeks: Story = { args: { history: { isRecording: true, points } } };
export const JustStarted: Story = { args: { history: { isRecording: true, points: points.slice(0, 1) } } };
export const NoDatabase: Story = { args: { history: { isRecording: false, points: [] } } };
