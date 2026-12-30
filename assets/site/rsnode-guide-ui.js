// Page extras for the rsNode guide. rsnode-guide.js unlocks and loads it, then fires rs:content:
// sticky header shadow, theme-color sync, password reveal toggle, error state styling,
// desktop TOC scroll-spy, and auto-built collapsible mobile TOC drawer.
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

  // Password visibility toggle
  const passwordInput = document.getElementById('guidePassword');
  const revealBtn = document.getElementById('guideReveal');
  if (passwordInput && revealBtn) {
    revealBtn.addEventListener('click', () => {
      const showing = passwordInput.type === 'text';
      passwordInput.type = showing ? 'password' : 'text';
      revealBtn.setAttribute('aria-pressed', String(!showing));
      revealBtn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
      revealBtn.setAttribute('title', showing ? 'Show password' : 'Hide password');
      passwordInput.focus();
    });
  }

  // Classify #guideStatus error vs neutral loading messages cleanly
  const statusEl = document.getElementById('guideStatus');
  const syncStatusTone = () => {
    if (!statusEl) return;
    const txt = (statusEl.textContent || '').trim().toLowerCase();
    const isError = Boolean(txt) && !txt.startsWith('loading') && !txt.startsWith('checking');
    statusEl.classList.toggle('is-error', isError);
  };
  if (statusEl) {
    syncStatusTone();
    new MutationObserver(syncStatusTone).observe(statusEl, {
      childList: true,
      characterData: true,
      subtree: true
    });
  }

  // Enhance dynamically injected #guide fragment on rs:content
  let tocObserver = null;
  const enhanceGuide = () => {
    const guide = document.getElementById('guide');
    if (!guide) return;

    if (tocObserver) {
      tocObserver.disconnect();
      tocObserver = null;
    }

    // Reset password reveal on unlock
    if (passwordInput && revealBtn && passwordInput.type === 'text') {
      passwordInput.type = 'password';
      revealBtn.setAttribute('aria-pressed', 'false');
      revealBtn.setAttribute('aria-label', 'Show password');
      revealBtn.setAttribute('title', 'Show password');
    }

    const toc = guide.querySelector('.toc');
    const content = guide.querySelector('.legal-content');
    if (!toc || !content) return;

    // Build collapsible mobile TOC drawer cloned from injected .toc links
    const existingMobile = guide.querySelector('.rg-mobile-toc');
    if (existingMobile) existingMobile.remove();

    const tocLinks = [...toc.querySelectorAll('a[href^="#"]')];
    if (tocLinks.length) {
      const details = document.createElement('details');
      details.className = 'rg-mobile-toc';
      const summary = document.createElement('summary');
      summary.textContent = `On this page (${tocLinks.length} sections)`;
      const list = document.createElement('ul');
      list.className = 'rg-mobile-toc__list';
      for (const a of tocLinks) {
        const li = document.createElement('li');
        const clone = document.createElement('a');
        clone.href = a.getAttribute('href') || '#';
        clone.textContent = a.textContent || '';
        li.appendChild(clone);
        list.appendChild(li);
      }
      details.appendChild(summary);
      details.appendChild(list);
      details.addEventListener('click', (e) => {
        if (e.target instanceof Element && e.target.closest('a[href^="#"]')) {
          details.removeAttribute('open');
        }
      });
      content.prepend(details);
    }

    // Desktop sticky TOC scroll-spy
    if ('IntersectionObserver' in window) {
      const links = new Map();
      for (const link of tocLinks) {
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
      tocObserver = new IntersectionObserver((entries) => {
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

      for (const sec of sections) tocObserver.observe(sec);
    }
  };

  enhanceGuide();
  document.addEventListener('rs:content', enhanceGuide);
})();
