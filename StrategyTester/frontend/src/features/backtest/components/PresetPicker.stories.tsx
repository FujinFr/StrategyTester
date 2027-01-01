import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { PRESETS } from '../utils/preset-strategies';
import PresetPicker from './PresetPicker';

const meta = { title: 'Backtest/PresetPicker', component: PresetPicker, args: { legend: 'Ready-made', presets: PRESETS, value: 0, onChange: () => {} } } satisfies Meta<typeof PresetPicker>;
export default meta;
type Story = StoryObj<typeof meta>;

function Live() {
  const [value, setValue] = useState(0);
  return <PresetPicker legend="Ready-made" presets={PRESETS} value={value} onChange={setValue} />;
}

export const Default: Story = { render: () => <Live /> };
export const Disabled: Story = { args: { disabled: true } };
