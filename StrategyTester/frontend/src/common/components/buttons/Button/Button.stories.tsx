import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from './Button';

const meta = {
  title: 'Design system/buttons/Button',
  component: Button,
} satisfies Meta<typeof Button>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Primary: Story = { args: { children: 'Lancer le backtest', variant: 'primary' } };
export const Ghost: Story = { args: { children: 'Annuler', variant: 'ghost' } };
export const Danger: Story = { args: { children: 'Retirer le wallet', variant: 'danger' } };
export const Disabled: Story = { args: { children: 'Indisponible', disabled: true } };
