import type { Meta, StoryObj } from '@storybook/react-vite';
import type { UTCTimestamp } from 'lightweight-charts';
import { TimeSeriesChart, type TimeSeriesPoint } from './TimeSeriesChart';

const start = Date.UTC(2026, 0, 1) / 1000;
const points: TimeSeriesPoint[] = Array.from({ length: 120 }, (_, i) => ({
  time: (start + i * 86_400) as UTCTimestamp,
  value: 10_000 * (1 + 0.002 * i + 0.05 * Math.sin(i / 7)),
}));

// 1h candles over 5 days: the time axis shows hours (daily points show dates only).
const hourly: TimeSeriesPoint[] = Array.from({ length: 120 }, (_, i) => ({
  time: (start + i * 3_600) as UTCTimestamp,
  value: 10_000 * (1 + 0.0005 * i + 0.02 * Math.sin(i / 5)),
}));

const meta = {
  title: 'Design system/charts/TimeSeriesChart',
  component: TimeSeriesChart,
} satisfies Meta<typeof TimeSeriesChart>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Equity: Story = { args: { points, height: 320 } };

export const Intraday: Story = { args: { points: hourly, height: 320 } };

export const WithMarkers: Story = {
  args: {
    points,
    height: 320,
    markers: [
      { time: points[10].time, position: 'belowBar', shape: 'arrowUp', tone: 'accent', text: 'L' },
      { time: points[30].time, position: 'inBar', shape: 'circle', tone: 'up' },
      { time: points[50].time, position: 'aboveBar', shape: 'arrowDown', tone: 'muted', text: 'S' },
      { time: points[70].time, position: 'inBar', shape: 'circle', tone: 'down' },
    ],
  },
};
