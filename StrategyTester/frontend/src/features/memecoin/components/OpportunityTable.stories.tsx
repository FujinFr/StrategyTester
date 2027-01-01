import type { Meta, StoryObj } from '@storybook/react-vite';
import { SCORED } from '../utils/assessment.fixtures';
import { OpportunityTable } from './OpportunityTable';

const meta = {
  title: 'Memecoin/OpportunityTable',
  component: OpportunityTable,
  args: { onSelect: () => undefined, now: Date.parse(SCORED.evaluatedAt) + 42_000 },
} satisfies Meta<typeof OpportunityTable>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    opportunities: [{
      mint: 'So11111111111111111111111111111111111111112', symbol: 'PEPE2', name: 'Pepe Two', creator: 'Cr3at0r1111111111111111111111111111111111111',
      createdAt: '2026-12-24T10:00:00.000Z', status: 'watched', assessment: SCORED,
    }],
  },
};
export const Empty: Story = { args: { opportunities: [] } };
