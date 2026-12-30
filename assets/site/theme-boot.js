// Synchronous pre-paint theme boot for pages with strict CSP (no inline scripts).
(() => {
  let theme;
  try {
    const url = new URL(location.href);
    const query = url.searchParams.get('theme');
    if (query === 'light' || query === 'dark' || query === 'auto') {
      theme = query;
      try {
        localStorage.setItem('ratspeak-theme', query);
      } catch {}
      url.searchParams.delete('theme');
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    } else {
      theme = localStorage.getItem('ratspeak-theme');
    }
  } catch {}
  if (theme !== 'light' && theme !== 'dark') theme = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#111b2e' : '#fbfcff');
})();
