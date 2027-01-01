import type { Meta, StoryObj } from '@storybook/react-vite';
import { METAS } from '../utils/metas.fixtures';
import { MetaTable } from './MetaTable';

const meta = {
  title: 'Memecoin/MetaTable', component: MetaTable, args: { metas: METAS.metas, onSelect: () => undefined },
} satisfies Meta<typeof MetaTable>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Empty: Story = { args: { metas: [] } };
