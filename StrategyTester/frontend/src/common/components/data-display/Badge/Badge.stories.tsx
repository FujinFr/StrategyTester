import type { Meta, StoryObj } from '@storybook/react-vite';
import { Badge } from './Badge';

const meta = {
  title: 'Design system/data-display/Badge',
  component: Badge,
} satisfies Meta<typeof Badge>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Up: Story = { args: { children: 'Authentic', tone: 'up' } };
export const Down: Story = { args: { children: 'Rejected', tone: 'down' } };
export const Warn: Story = { args: { children: 'Quarantine', tone: 'warn' } };
export const Mock: Story = { args: { children: 'MOCK', tone: 'mock' } };
export const Neutral: Story = { args: { children: 'Watched', tone: 'neutral' } };
