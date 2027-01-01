import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn, userEvent } from 'storybook/test';
import { BREAKOUT_RULE } from '../utils/comparison';
import { ruleToText } from '../utils/rule-text';
import RuleJsonField from './RuleJsonField';

const meta = {
  title: 'Backtest/RuleJsonField',
  component: RuleJsonField,
  args: { value: '', onChange: fn(), disabled: false },
  play: async ({ canvas }) => { await userEvent.click(canvas.getByText(/write or correct/i)); },
} satisfies Meta<typeof RuleJsonField>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};
export const Filled: Story = { args: { value: ruleToText(BREAKOUT_RULE) } };
export const Wrong: Story = { args: { value: '{ "version": 1, "long": {} }', error: 'long: every { … } needs a "type".' } };
