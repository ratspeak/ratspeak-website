// Synchronous pre-paint theme boot for pages with strict CSP (no inline scripts).
(() => {
  let theme;
  try {
    const url = new URL(location.href);
    const query = url.searchParams.get('theme');
    if (query === 'light' || query === 'dark') {
      theme = query;
      try {
        if (query === 'light') localStorage.setItem('ratspeak-theme', 'light');
        else localStorage.removeItem('ratspeak-theme');
      } catch {}
      url.searchParams.delete('theme');
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    } else {
      theme = localStorage.getItem('ratspeak-theme');
    }
  } catch {}
  if (theme !== 'light' && theme !== 'dark') theme = 'dark';
  document.documentElement.setAttribute('data-theme', theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#10208c' : '#1838ed');
})();
