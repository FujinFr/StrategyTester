import type { Meta, StoryObj } from '@storybook/react-vite';
import { HOT, TOO_EARLY } from '../utils/hype.fixtures';
import { MarketHypePanel } from './MarketHypePanel';

const checkedAt: number = Date.parse(HOT.computedAt);

const meta = {
  title: 'Memecoin/MarketHypePanel',
  component: MarketHypePanel,
  args: { hype: HOT, checkedAt },
} satisfies Meta<typeof MarketHypePanel>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const NoScoreYet: Story = { args: { hype: TOO_EARLY } };
export const Old: Story = { args: { checkedAt: checkedAt + 60 * 60_000 } };
export const NeverMeasured: Story = { args: { hype: null } };
