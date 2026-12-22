// Runs before the first paint, so the page never flashes the wrong theme.
document.documentElement.dataset.theme = matchMedia('(prefers-color-scheme: light)').matches
  ? 'light'
  : 'dark';
