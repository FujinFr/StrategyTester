import type { Meta, StoryObj } from '@storybook/react-vite';
import { Badge } from './Badge';

const meta = {
  title: 'Design system/data-display/Badge',
  component: Badge,
} satisfies Meta<typeof Badge>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Up: Story = { args: { children: 'Authentique', tone: 'up' } };
export const Down: Story = { args: { children: 'Rejeté', tone: 'down' } };
export const Warn: Story = { args: { children: 'Quarantaine', tone: 'warn' } };
export const Mock: Story = { args: { children: 'MOCK', tone: 'mock' } };
export const Neutral: Story = { args: { children: 'Surveillé', tone: 'neutral' } };
