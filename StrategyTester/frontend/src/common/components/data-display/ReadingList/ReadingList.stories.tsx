import type { Meta, StoryObj } from '@storybook/react-vite';
import { ReadingList } from './ReadingList';

const meta = {
  title: 'Common/ReadingList',
  component: ReadingList,
  args: {
    readings: [
      { tone: 'up', label: 'Good sign', text: 'The figure, and why it is one.' },
      { tone: 'warn', label: 'To check', text: 'What is not known yet.' },
      { tone: 'down', label: 'Bad sign', text: 'The figure, and what it may cost.' },
    ],
  },
} satisfies Meta<typeof ReadingList>;
export default meta;

export const Default: StoryObj<typeof meta> = {};
