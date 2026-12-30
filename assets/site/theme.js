// Light/dark for every page: follows the device until the button picks the other theme.
// The head boot script sets the first one. Picking the device's own theme stores 'auto', which follows it again.
(() => {
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="theme-color"]');
  const light = matchMedia('(prefers-color-scheme: light)');
  const device = () => (light.matches ? 'light' : 'dark');
  const saved = () => {
    try { return localStorage.getItem('ratspeak-theme'); } catch { return null; }
  };

  function apply(theme) {
    root.setAttribute('data-theme', theme);
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#111b2e' : '#fbfcff');
    for (const button of document.querySelectorAll('[data-theme-toggle]')) {
      const dark = theme === 'dark';
      button.setAttribute('aria-pressed', String(dark));
      button.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
      button.title = dark ? 'Switch to light theme' : 'Switch to dark theme';
    }
  }

  for (const button of document.querySelectorAll('[data-theme-toggle]')) {
    button.addEventListener('click', () => {
      const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem('ratspeak-theme', next === device() ? 'auto' : next); } catch {}
      apply(next);
    });
  }

  light.addEventListener('change', () => {
    const choice = saved();
    if (choice !== 'light' && choice !== 'dark') apply(device());
  });

  // Carry an explicit theme choice across ratspeak.org -> docs.ratspeak.org without cookies.
  // Visitors who never used the button have no stored value, so their links stay untouched.
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0) return;
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!link) return;
    let url;
    try { url = new URL(link.href); } catch { return; }
    if (url.hostname !== 'docs.ratspeak.org' || url.searchParams.has('theme')) return;
    const choice = saved();
    if (choice !== 'light' && choice !== 'dark' && choice !== 'auto') return;
    url.searchParams.set('theme', choice);
    const original = link.getAttribute('href');
    link.href = url.href;
    if (original !== null) {
      setTimeout(() => link.setAttribute('href', original), 0);
    }
  });

  apply(root.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
})();
