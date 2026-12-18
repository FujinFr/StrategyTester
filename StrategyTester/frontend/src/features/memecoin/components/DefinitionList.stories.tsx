import type { Meta, StoryObj } from '@storybook/react-vite';
import { DefinitionList } from './DefinitionList';

const meta = {
  title: 'Memecoin/DefinitionList',
  component: DefinitionList,
} satisfies Meta<typeof DefinitionList>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    rows: [
      { label: 'Nom', value: 'Pepe Two (PEPE2)' },
      { label: 'Mint', value: 'So11111111111111111111111111111111111111112', address: true },
      { label: 'Créé le (heure locale)', value: '01/12/2026 10:15' },
    ],
  },
};
