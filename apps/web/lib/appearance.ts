import type { Theme } from '@studio/shared';
import { applyAppearance, type Appearance } from '@studio/ui';

// The copy that `public/theme.js` uses before the next page is drawn.
const KEY = 'appearance';
/** A theme chosen before signing in, which the account does not know yet. */
const CHOSEN = 'theme-chosen';
const DEFAULT: Appearance = { theme: 'system', reduceEffects: false, dataSaver: false };

/** Private windows can refuse. The only loss is a brief flash of another theme. */
const tryStorage = <T>(use: (storage: Storage) => T): T | undefined => {
  try {
    return use(localStorage);
  } catch {
    return undefined;
  }
};

/** Shows it now, and from the first moment of the next page. */
export function showAppearance(appearance: Appearance): void {
  const root = document.documentElement;
  applyAppearance(root, appearance);
  // What is around the page: the bar of a phone, or the window of the installed app.
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', getComputedStyle(root).getPropertyValue('--bg'));
  tryStorage((storage) => {
    storage.setItem(KEY, JSON.stringify(appearance));
  });
}

export const appearanceHere = (): Appearance => ({
  ...DEFAULT,
  ...(tryStorage((storage) => JSON.parse(storage.getItem(KEY) ?? '{}') as Partial<Appearance>) ??
    {}),
});

/** For somebody who is not signed in. The account gets it when they do. */
export function chooseThemeHere(theme: Theme): void {
  showAppearance({ ...appearanceHere(), theme });
  tryStorage((storage) => {
    storage.setItem(CHOSEN, theme);
  });
}

/** What was chosen before signing in. Asking a second time gives nothing. */
export const takeChosenTheme = (): Theme | null | undefined =>
  tryStorage((storage) => {
    const chosen = storage.getItem(CHOSEN) as Theme | null;
    storage.removeItem(CHOSEN);
    return chosen;
  });
