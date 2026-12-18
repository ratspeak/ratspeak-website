// Zen of Reticulum: reading progress bar, sticky chapter spy, and mobile TOC polish.
(() => {
  const bar = document.querySelector('.zen-progress__bar');
  const sheet = document.querySelector('.zen-sheet');

  if (bar && sheet) {
    let ticking = false;
    const update = () => {
      ticking = false;
      const total = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const passed = Math.min(total, Math.max(0, window.scrollY));
      bar.style.width = ((passed / total) * 100).toFixed(2) + '%';
    };
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    update();
  }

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
        // Fallback when between thresholds: pick the last chapter scrolled past
        let current = chapters[0];
        for (const c of chapters) {
          if (c.getBoundingClientRect().top <= 140) current = c;
        }
        setActive(current);
      }
    }, { rootMargin: '-10% 0px -65% 0px' });

    for (const sec of chapters) observer.observe(sec);
  }

  // Collapse the mobile chapter drawer after choosing a chapter
  const mobileToc = document.querySelector('.zen-mobile-toc');
  if (mobileToc) {
    mobileToc.addEventListener('click', (e) => {
      if (e.target.closest('a[href^="#"]')) mobileToc.removeAttribute('open');
    });
  }
})();
