import type { Meta, StoryObj } from '@storybook/react-vite';
import { SentenceList } from './SentenceList';

const meta = {
  title: 'Memecoin/SentenceList',
  component: SentenceList,
} satisfies Meta<typeof SentenceList>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { title: 'Risques', sentences: ['part du créateur : 8 %', 'volume en allers-retours : 40 %'] } };
export const Empty: Story = { args: { title: 'Risques', sentences: [] } };
