// Runs before the first paint, so the page never flashes the wrong theme.
// The copy is written by lib/appearance.ts.
(() => {
  const GROUNDS = { light: '#ffffff', dark: '#0f172a', blue: '#0d3c6b' };
  const light = matchMedia('(prefers-color-scheme: light)');
  const root = document.documentElement;
  const around = document.createElement('meta');
  around.name = 'theme-color';
  document.head.append(around);

  const show = () => {
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem('appearance') ?? '{}');
    } catch {
      // Unreadable or not allowed: follow the device.
    }
    const deviceTheme = light.matches ? 'light' : 'dark';
    root.dataset.theme = Object.hasOwn(GROUNDS, saved.theme) ? saved.theme : deviceTheme;
    root.dataset.effects = saved.reduceEffects || saved.dataSaver ? 'reduced' : 'full';
    around.content = GROUNDS[root.dataset.theme];
  };
  show();
  // Many devices turn dark in the evening, also while a page is open.
  light.addEventListener('change', show);
  // Another tab chose something else.
  addEventListener('storage', show);

  // For components/install-app.tsx. The browser can ask before the page is ready to listen.
  addEventListener('beforeinstallprompt', (question) => {
    question.preventDefault();
    window.installQuestion = question;
  });
})();
