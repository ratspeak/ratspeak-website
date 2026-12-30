/* Ratspeak Token — 2026 Lightweight Enhancements
   Theme-color sync, sticky topbar scrolled state, and click-to-copy contract & email. */

(() => {
  const DEFAULT_CONTRACT = '0xf1e9baa65d418a9025e1851dd2d37f1ad208bba3';
  const COPY_SVG = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="7" width="9" height="9" rx="2"/><path d="M4 13V5a1 1 0 0 1 1-1h8"/></svg>';
  const CHECK_SVG = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m4.5 10.5 3.5 3.5 7.5-8"/></svg>';

  const writeClipboard = async (text) => {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch {}
    ta.remove();
  };

  /* 1. Sync theme-color meta with 2026 topbar tones */
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    const syncTheme = () => {
      const dark = document.documentElement.getAttribute('data-theme') !== 'light';
      meta.setAttribute('content', dark ? '#111b2e' : '#fbfcff');
    };
    syncTheme();
    window.setTimeout(syncTheme, 0);
    document.addEventListener('DOMContentLoaded', () => {
      syncTheme();
      window.setTimeout(syncTheme, 0);
    }, { once: true });
    new MutationObserver(syncTheme).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme']
    });
  }

  /* 2. Sticky topbar scrolled shadow state */
  const topbarWrap = document.querySelector('.hm-topbar-wrap');
  if (topbarWrap) {
    const syncTopbar = () => topbarWrap.classList.toggle('is-scrolled', window.scrollY > 8);
    syncTopbar();
    window.addEventListener('scroll', syncTopbar, { passive: true });
  }

  /* 3. Click-to-copy canonical Base contract */
  document.querySelectorAll('[data-copy-contract]').forEach((btn) => {
    let timer = null;
    btn.addEventListener('click', () => {
      const contract = btn.getAttribute('data-copy-contract') || DEFAULT_CONTRACT;
      void writeClipboard(contract).then(() => {
        const ico = btn.querySelector('[data-copy-icon]');
        const lbl = btn.querySelector('[data-copy-label]');
        const status = btn.parentElement?.querySelector('[data-copy-status]') || btn.querySelector('[data-copy-status]');
        btn.classList.add('is-copied');
        if (ico) ico.innerHTML = CHECK_SVG;
        if (lbl) lbl.textContent = 'Copied';
        if (status) status.textContent = 'Base contract address copied.';
        clearTimeout(timer);
        timer = setTimeout(() => {
          btn.classList.remove('is-copied');
          if (ico) ico.innerHTML = COPY_SVG;
          if (lbl) lbl.textContent = 'Copy';
          if (status) status.textContent = '';
        }, 1500);
      });
    });
  });

  /* 4. Desktop click-to-copy email, native mailto: on coarse pointers */
  document.querySelectorAll('[data-copy-email]').forEach((link) => {
    let timer = null;
    link.addEventListener('click', (event) => {
      if (window.matchMedia('(pointer: coarse)').matches) return;
      event.preventDefault();
      const email = link.getAttribute('data-copy-email') || 'mail@ratspeak.org';
      void writeClipboard(email).then(() => {
        link.classList.add('is-copied');
        clearTimeout(timer);
        timer = setTimeout(() => link.classList.remove('is-copied'), 1500);
      });
    });
  });
})();
