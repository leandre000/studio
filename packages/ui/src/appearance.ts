export interface Appearance {
  theme: 'system' | 'blue' | 'dark' | 'light';
  reduceEffects: boolean;
  dataSaver: boolean;
}

/**
 * Puts a person's display settings on the page. Data-saver also turns effects off
 * (FR-ENG-004), so styles only need to look at `data-effects`.
 */
export function applyAppearance(
  root: HTMLElement,
  { theme, reduceEffects, dataSaver }: Appearance,
) {
  const prefersLight = () => matchMedia('(prefers-color-scheme: light)').matches;
  root.dataset['theme'] = theme === 'system' ? (prefersLight() ? 'light' : 'dark') : theme;
  root.dataset['effects'] = reduceEffects || dataSaver ? 'reduced' : 'full';
}
