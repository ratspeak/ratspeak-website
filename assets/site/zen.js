// Zen of Reticulum — 2026 reading progress, sticky chapter spy, header elevation, theme-color sync.
(() => {
  const bar = document.querySelector('.zen-progress__bar');
  const topbar = document.querySelector('.hm-topbar-wrap');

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

  let scrollableHeight = 1;
  let measureQueued = false;
  let ticking = false;
  let isScrolled = false;

  const updateScroll = () => {
    ticking = false;
    const y = window.scrollY;
    if (topbar) {
      const nextScrolled = y > 8;
      if (nextScrolled !== isScrolled) {
        isScrolled = nextScrolled;
        topbar.classList.toggle('is-scrolled', isScrolled);
      }
    }
    if (bar) {
      const ratio = Math.min(1, Math.max(0, y / scrollableHeight));
      bar.style.transform = 'scaleX(' + ratio.toFixed(4) + ')';
    }
  };
  const onScroll = () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(updateScroll);
    }
  };
  const measureScrollable = () => {
    measureQueued = false;
    scrollableHeight = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    updateScroll();
  };
  const scheduleMeasure = () => {
    if (!measureQueued) {
      measureQueued = true;
      requestAnimationFrame(measureScrollable);
    }
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', scheduleMeasure, { passive: true });
  window.addEventListener('load', scheduleMeasure, { once: true });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(scheduleMeasure).catch(() => {});
  }
  measureScrollable();

  // Highlight active chapter in the sticky rail
  const rail = document.querySelector('.zen-rail');
  if (rail && 'IntersectionObserver' in window) {
    const links = new Map();
    for (const a of rail.querySelectorAll('a[href^="#"]')) {
      const target = document.getElementById(a.hash.slice(1));
      if (target) links.set(target, a);
    }
    const chapters = [...links.keys()];
    const setActive = (active) => {
      for (const [sec, a] of links) {
        if (sec === active) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      }
    };
    if (chapters.length) setActive(chapters[0]);

    const visible = new Set();
    const observer = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) visible.add(e.target);
        else visible.delete(e.target);
      }
      const first = chapters.find((c) => visible.has(c));
      if (first) {
        setActive(first);
      } else {
        let current = chapters[0];
        for (const c of chapters) {
          if (c.getBoundingClientRect().top <= 160) current = c;
        }
        setActive(current);
      }
    }, { rootMargin: '-12% 0px -64% 0px' });

    for (const sec of chapters) observer.observe(sec);
  }

  // Collapse mobile chapter drawer after choosing a chapter
  const mobileToc = document.querySelector('.zen-mobile-toc');
  if (mobileToc) {
    mobileToc.addEventListener('click', (e) => {
      if (e.target.closest('a[href^="#"]')) mobileToc.removeAttribute('open');
    });
    mobileToc.addEventListener('toggle', scheduleMeasure);
  }
})();
