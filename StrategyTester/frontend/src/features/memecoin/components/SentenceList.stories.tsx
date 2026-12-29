import type { Meta, StoryObj } from '@storybook/react-vite';
import { SentenceList } from './SentenceList';

const meta = {
  title: 'Memecoin/SentenceList',
  component: SentenceList,
} satisfies Meta<typeof SentenceList>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { title: 'Risks', sentences: ['creator share: 8%', 'round-trip volume: 40%'] } };
export const Empty: Story = { args: { title: 'Risks', sentences: [] } };
