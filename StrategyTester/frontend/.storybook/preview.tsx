import type { Preview } from '@storybook/react-vite'
// the app's identity, applied to every story
import '@fontsource-variable/archivo/wdth.css'
import '../src/common/styles/tokens.css'
import '../src/index.css'

const preview: Preview = {
  parameters: {
    backgrounds: {
      options: {
        app: { name: 'App', value: '#ffffff' },
        surface: { name: 'Raised', value: '#f6f3f0' },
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
