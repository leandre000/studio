import type { Preview } from '@storybook/react-vite';
import { useLayoutEffect } from 'react';
import { applyAppearance, type Appearance } from '../src/index.ts';
import '../src/styles/index.css';

const preview: Preview = {
  parameters: {
    // Any accessibility problem fails the test run.
    a11y: { test: 'error' },
    layout: 'fullscreen',
  },
  globalTypes: {
    theme: {
      toolbar: {
        title: 'Theme',
        icon: 'contrast',
        items: ['blue', 'dark', 'light'],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: 'blue' },
  decorators: [
    function WithTheme(Story, { globals }) {
      const theme = globals['theme'] as Appearance['theme'];
      useLayoutEffect(() => {
        applyAppearance(document.documentElement, {
          theme,
          reduceEffects: false,
          dataSaver: false,
        });
      }, [theme]);
      return (
        <main style={{ padding: 32 }}>
          <Story />
        </main>
      );
    },
  ],
};
export default preview;
