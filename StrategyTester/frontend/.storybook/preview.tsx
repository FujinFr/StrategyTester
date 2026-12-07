import type { Preview } from '@storybook/react-vite'
// the app's identity, applied to every story
import '../src/common/styles/tokens.css'

const preview: Preview = {
  parameters: {
    backgrounds: {
      options: {
        app: { name: 'App', value: '#0b0e14' },
        surface: { name: 'Surface', value: '#121722' },
      },
    },
    controls: {
      matchers: {
       color: /(background|color)$/i,
       date: /Date$/i,
      },
    },
  },
  initialGlobals: { backgrounds: { value: 'app' } },
};

export default preview;
