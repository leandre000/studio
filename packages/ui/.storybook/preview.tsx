import type { Preview } from '@storybook/react-vite';
import { useLayoutEffect } from 'react';
import { applyAppearance } from '../src/index.ts';
import '../src/styles/index.css';

const preview: Preview = {
  parameters: {
    // Any accessibility problem fails the test run.
    a11y: { test: 'error' },
    layout: 'fullscreen',
  },
  globalTypes: {
    theme: {
      toolbar: { title: 'Theme', icon: 'contrast', items: ['dark', 'light'], dynamicTitle: true },
    },
  },
  initialGlobals: { theme: 'dark' },
  decorators: [
    function WithTheme(Story, { globals }) {
      const theme = globals['theme'] === 'light' ? 'light' : 'dark';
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
