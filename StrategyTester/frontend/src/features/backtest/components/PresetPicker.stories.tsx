import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import PresetPicker from './PresetPicker';

const meta = { title: 'Backtest/PresetPicker', component: PresetPicker, args: { value: 0, onChange: () => {} } } satisfies Meta<typeof PresetPicker>;
export default meta;
type Story = StoryObj<typeof meta>;

function Live() {
  const [value, setValue] = useState(0);
  return <PresetPicker value={value} onChange={setValue} />;
}

export const Default: Story = { render: () => <Live /> };
export const Disabled: Story = { args: { disabled: true } };
