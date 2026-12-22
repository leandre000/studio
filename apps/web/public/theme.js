// Runs before the first paint, so the page never flashes the wrong theme.
// The copy is written by lib/appearance.ts.
(() => {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem('appearance') ?? '{}');
  } catch {
    // Unreadable or not allowed: follow the device.
  }
  const root = document.documentElement;
  const deviceTheme = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  root.dataset.theme = ['light', 'dark'].includes(saved.theme) ? saved.theme : deviceTheme;
  root.dataset.effects = saved.reduceEffects || saved.dataSaver ? 'reduced' : 'full';
})();
