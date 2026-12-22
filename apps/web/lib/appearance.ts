import { applyAppearance, type Appearance } from '@studio/ui';

/** Shows it now, and leaves a copy for `public/theme.js` to use before the next page is drawn. */
export function showAppearance(appearance: Appearance): void {
  applyAppearance(document.documentElement, appearance);
  try {
    localStorage.setItem('appearance', JSON.stringify(appearance));
  } catch {
    // Private windows can refuse. The only loss is a brief flash of the other theme.
  }
}
