// Light/dark toggle shared by every page; the head boot script sets the first theme (dark unless chosen).
(() => {
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="theme-color"]');

  function apply(theme) {
    root.setAttribute('data-theme', theme);
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#10208c' : '#1838ed');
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
      try { localStorage.setItem('ratspeak-theme', next); } catch {}
      apply(next);
    });
  }

  // Carry an explicit theme choice across ratspeak.org -> docs.ratspeak.org without cookies.
  // Untouched default-dark visitors have no stored value, so their links stay untouched.
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0) return;
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!link) return;
    let url;
    try { url = new URL(link.href); } catch { return; }
    if (url.hostname !== 'docs.ratspeak.org' || url.searchParams.has('theme')) return;
    let saved = null;
    try { saved = localStorage.getItem('ratspeak-theme'); } catch {}
    if (saved !== 'light' && saved !== 'dark') return;
    if (saved === 'dark') {
      try { localStorage.removeItem('ratspeak-theme'); } catch {}
    }
    url.searchParams.set('theme', saved);
    const original = link.getAttribute('href');
    link.href = url.href;
    if (original !== null) {
      setTimeout(() => link.setAttribute('href', original), 0);
    }
  });

  apply(root.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
})();
