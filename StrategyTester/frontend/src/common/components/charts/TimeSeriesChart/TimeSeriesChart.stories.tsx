import type { Meta, StoryObj } from '@storybook/react-vite';
import type { UTCTimestamp } from 'lightweight-charts';
import { TimeSeriesChart, type TimeSeriesPoint } from './TimeSeriesChart';

const start = Date.UTC(2026, 0, 1) / 1000;
const points: TimeSeriesPoint[] = Array.from({ length: 120 }, (_, i) => ({
  time: (start + i * 86_400) as UTCTimestamp,
  value: 10_000 * (1 + 0.002 * i + 0.05 * Math.sin(i / 7)),
}));

const meta = {
  title: 'Design system/charts/TimeSeriesChart',
  component: TimeSeriesChart,
} satisfies Meta<typeof TimeSeriesChart>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Equity: Story = { args: { points, height: 320 } };
