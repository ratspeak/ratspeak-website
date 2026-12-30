// Shared 2026 utility script for legal, support, and 404 pages:
// sticky header elevation, theme-color sync, TOC scrollspy, mobile TOC collapse, copy-email buttons.
(() => {
  const topbar = document.querySelector('.hm-topbar-wrap');
  const syncScroll = () => {
    if (topbar) topbar.classList.toggle('is-scrolled', window.scrollY > 8);
  };
  window.addEventListener('scroll', syncScroll, { passive: true });
  syncScroll();

  const syncThemeColor = () => {
    const m = document.querySelector('meta[name="theme-color"]');
    if (!m) return;
    const isDark = document.documentElement.getAttribute('data-theme') !== 'light';
    m.setAttribute('content', isDark ? '#111b2e' : '#fbfcff');
  };
  syncThemeColor();
  document.addEventListener('DOMContentLoaded', syncThemeColor, { once: true });
  setTimeout(syncThemeColor, 0);
  new MutationObserver(syncThemeColor).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme']
  });

  // Sticky TOC scrollspy
  const toc = document.querySelector('.pg-toc');
  if (toc && 'IntersectionObserver' in window) {
    const links = new Map();
    for (const link of toc.querySelectorAll('a[href^="#"]')) {
      const target = document.getElementById(link.hash.slice(1));
      if (target) links.set(target, link);
    }
    const sections = [...links.keys()];
    const setActive = (active) => {
      for (const [sec, a] of links) {
        if (sec === active) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      }
    };
    if (sections.length) setActive(sections[0]);

    const visible = new Set();
    const observer = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) visible.add(e.target);
        else visible.delete(e.target);
      }
      const first = sections.find((s) => visible.has(s));
      if (first) {
        setActive(first);
      } else {
        let current = sections[0];
        for (const s of sections) {
          if (s.getBoundingClientRect().top <= 140) current = s;
        }
        setActive(current);
      }
    }, { rootMargin: '-12% 0px -65% 0px' });

    for (const sec of sections) observer.observe(sec);
  }

  // Collapse mobile TOC drawer after selecting a section
  const mobileToc = document.querySelector('.pg-mobile-toc');
  if (mobileToc) {
    mobileToc.addEventListener('click', (e) => {
      if (e.target.closest('a[href^="#"]')) mobileToc.removeAttribute('open');
    });
  }

  // Copy-to-clipboard buttons (e.g., mail@ratspeak.org)
  document.addEventListener('click', async (e) => {
    const btn = e.target instanceof Element ? e.target.closest('[data-copy]') : null;
    if (!btn) return;
    const text = btn.getAttribute('data-copy');
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    const label = btn.querySelector('[data-copy-label]');
    const prev = label ? label.textContent : btn.textContent;
    btn.classList.add('is-copied');
    if (label) label.textContent = 'Copied';
    else btn.textContent = 'Copied';
    clearTimeout(btn._copyTimer);
    btn._copyTimer = setTimeout(() => {
      btn.classList.remove('is-copied');
      if (label) label.textContent = prev;
      else btn.textContent = prev;
    }, 1800);
  });
})();
