import type { Meta, StoryObj } from '@storybook/react-vite';
import { PageHeader } from './PageHeader';

const meta = {
  title: 'Design system/layout/PageHeader',
  component: PageHeader,
} satisfies Meta<typeof PageHeader>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { title: 'Memecoins', subtitle: 'Pump.fun tokens on the bonding curve' } };
