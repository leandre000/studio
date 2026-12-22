import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { applyAppearance } from './appearance.ts';
import { Button } from './button.tsx';

const meta = { title: 'Foundations/Effects' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

/** Reduce effects and Data-saver both stop movement (FR-ENG-004). */
export const Reduced: Story = {
  render: () => (
    <Button variant="primary" loading loadingLabel="Saving...">
      Save changes
    </Button>
  ),
  play: async ({ canvasElement }) => {
    const spinner = canvasElement.querySelector('.s-spinner');
    if (!spinner) throw new Error('No spinner');
    const root = document.documentElement;
    const animation = () => getComputedStyle(spinner).animationName;

    applyAppearance(root, { theme: 'dark', reduceEffects: false, dataSaver: false });
    await expect(animation()).toBe('s-spin');
    applyAppearance(root, { theme: 'dark', reduceEffects: true, dataSaver: false });
    await expect(animation()).toBe('none');
    applyAppearance(root, { theme: 'dark', reduceEffects: false, dataSaver: true });
    await expect(animation()).toBe('none');
  },
};
