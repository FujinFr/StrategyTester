import type { Meta, StoryObj } from '@storybook/react-vite';
import { ErrorMessage } from './ErrorMessage';

const meta: Meta<typeof ErrorMessage> = {
  title: 'Design system/feedback/ErrorMessage',
  component: ErrorMessage,
};
export default meta;
type Story = StoryObj<typeof ErrorMessage>;

export const Default: Story = { args: { message: 'Invalid rule: long.left.period must be >= 1' } };
export const TitleOnly: Story = { args: { title: 'Trop de requêtes' } };
export const WithTitle: Story = { args: { title: 'Règle invalide', message: 'long.left.period: must be in [1, 5000], got 0' } };
export const MultiLine: Story = { args: { message: 'The AI could not produce a valid rule. Rephrase your strategy.\n/ must have required property \'long\'' } };
