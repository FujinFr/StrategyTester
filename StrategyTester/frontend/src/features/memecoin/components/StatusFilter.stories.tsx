import type { Meta, StoryObj } from '@storybook/react-vite';
import { POSITION_STATUSES } from '../types';
import { POSITION_STATUS_LABELS } from '../utils/paper';
import { StatusFilter } from './StatusFilter';

// Generic over the status union: shown here with the paper position statuses.
const meta = {
  title: 'Memecoin/StatusFilter',
  component: StatusFilter,
  args: { statuses: POSITION_STATUSES, labels: POSITION_STATUS_LABELS, onChange: () => undefined },
} satisfies Meta<typeof StatusFilter>;
export default meta;

type Story = StoryObj<typeof meta>;

export const AllStatuses: Story = { args: { value: undefined } };
export const Closed: Story = { args: { value: 'closed' } };
