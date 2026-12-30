import * as rns from '/assets/site/rns-demo.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const stillness = window.matchMedia('(prefers-reduced-motion: reduce)');

/* ── 1. Theme-color meta sync ───────────────────────────── */
const themeMeta = $('meta[name="theme-color"]');
if (themeMeta) {
  const syncThemeColor = () => {
    const isDark = document.documentElement.getAttribute('data-theme') !== 'light';
    themeMeta.setAttribute('content', isDark ? '#111b2e' : '#fbfcff');
  };
  syncThemeColor();
  document.addEventListener('DOMContentLoaded', () => {
    syncThemeColor();
    setTimeout(syncThemeColor, 0);
  }, { once: true });
  setTimeout(syncThemeColor, 0);
  new MutationObserver(syncThemeColor).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme']
  });
}

/* ── 1b. Sticky topbar scrolled state ───────────────────── */
const topbarWrap = $('.hm-topbar-wrap');
if (topbarWrap) {
  const syncTopbar = () => topbarWrap.classList.toggle('is-scrolled', window.scrollY > 8);
  syncTopbar();
  window.addEventListener('scroll', syncTopbar, { passive: true });
}

/* ── Roving keyboard helper ─────────────────────────────── */
function rove(container, buttons, select) {
  container?.addEventListener('keydown', (e) => {
    const i = buttons.indexOf(document.activeElement);
    const last = buttons.length - 1;
    if (i < 0) return;
    let next;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') next = i === last ? 0 : i + 1;
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') next = i === 0 ? last : i - 1;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = last;
    else return;
    e.preventDefault();
    select(buttons[next]);
    buttons[next].focus();
  });
}

/* ── 2. Platform-smart download CTAs ────────────────────── */
const ALSO = {
  mac: ['macOS', '/download.html#macos'],
  windows: ['Windows', '/download.html#windows'],
  linux: ['Linux', '/download.html#linux'],
  desktop: ['desktop', '/download.html#desktop'],
  android: ['Android', '/download.html#android'],
  ios: ['iOS', '/download.html#ios'],
  grapheneos: ['GrapheneOS', '/download.html#android']
};
const HERO_PLAN = {
  macos: { label: 'Download (macOS)', icon: 'i-os-macos', page: '/download.html#macos', also: ['windows', 'linux', 'android', 'ios', 'grapheneos'] },
  windows: { label: 'Download (Windows)', icon: 'i-os-windows', page: '/download.html#windows', also: ['mac', 'linux', 'android', 'ios', 'grapheneos'] },
  linux: { label: 'Download (Linux)', icon: 'i-os-linux', page: '/download.html#linux', also: ['mac', 'windows', 'android', 'ios', 'grapheneos'] },
  android: { label: 'Download (Android)', icon: 'i-os-android', page: '/download.html#android', also: ['grapheneos', 'ios', 'desktop'] },
  ios: { label: 'Download (iOS)', icon: 'i-os-ios', page: '/download.html#ios', also: ['android', 'grapheneos', 'desktop'] }
};

function detectDevice() {
  const ua = (navigator.userAgent || '').toLowerCase();
  if (/iphone|ipad|ipod/.test(ua) || (/macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/android/.test(ua)) return 'android';
  if (/windows/.test(ua)) return 'windows';
  if (/macintosh|mac os x/.test(ua)) return 'macos';
  if (/linux|cros|x11/.test(ua)) return 'linux';
  return null;
}

const device = detectDevice();
const plan = HERO_PLAN[device];
const downloadPage = plan?.page || '/download.html';
if (plan) {
  const applyDownloadCta = (btn) => {
    if (!btn) return;
    const labelEl = $('.hero-get-label', btn);
    if (labelEl) labelEl.textContent = plan.label;
    else btn.textContent = plan.label;
    const useEl = $('svg.hm-btn__ic use', btn);
    if (useEl && plan.icon) useEl.setAttribute('href', `#${plan.icon}`);
    btn.href = plan.page;
  };
  applyDownloadCta($('#hero-get'));
  applyDownloadCta($('#card-primary-cta'));
  const alsoEl = $('#hero-also');
  if (alsoEl) {
    const parts = ['Also on '];
    plan.also.forEach((key, i) => {
      const [text, href] = ALSO[key];
      const a = document.createElement('a');
      a.href = href;
      a.textContent = text;
      if (i) parts.push(i === plan.also.length - 1 ? (plan.also.length > 2 ? ', and ' : ' and ') : ', ');
      parts.push(a);
    });
    parts.push('.');
    alsoEl.replaceChildren(...parts);
  }
}

/* ── 2a. Region-aware LoRa frequency display (timezone only, zero tracking) ── */
function detectLoraFreq() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (
      /^(Europe|Africa)\//.test(tz) ||
      /^Atlantic\/(Azores|Canary|Faroe|Madeira|Reykjavik)$/.test(tz) ||
      /^Asia\/(Kolkata|Calcutta|Dubai|Riyadh|Jerusalem|Istanbul|Tehran)$/.test(tz)
    ) {
      return '868 MHz';
    }
    if (/^Asia\/(Tokyo|Seoul|Singapore|Taipei|Bangkok|Hong_Kong|Jakarta|Manila|Kuala_Lumpur|Ho_Chi_Minh)$/.test(tz)) {
      return '923 MHz';
    }
  } catch {}
  return '915 MHz';
}

function detectDistanceUnit() {
  try {
    const lang = (navigator.language || '').toUpperCase();
    const region = lang.split('-')[1] || '';
    if (region === 'US' || region === 'GB' || region === 'LR' || region === 'MM') return 'miles';
    if (region) return 'kilometers';
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (/^(America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit|Indiana\/|Kentucky\/|North_Dakota\/|Boise|Juneau|Sitka|Yakutat|Nome|Adak)|Pacific\/Honolulu|Europe\/London|US\/)/.test(tz)) {
      return 'miles';
    }
  } catch {}
  return 'kilometers';
}

const loraFreq = detectLoraFreq();
const distanceUnit = detectDistanceUnit();
if (loraFreq !== '915 MHz') {
  $$('[data-lora-freq]').forEach((el) => {
    el.textContent = loraFreq;
  });
}

/* ── 2b. Hero headline word rotator ("messaging / network / browsing / apps") ── */
const heroRot = $('#heroRot');
if (heroRot) {
  const words = $$('.hm-rot__word', heroRot);
  let idx = 0;
  let widths = [];
  let timer = null;
  let inView = true;

  let lastFontSize = '';

  const measure = (force = false) => {
    const titleEl = $('#hero-title') || heroRot;
    const fs = getComputedStyle(titleEl).fontSize;
    if (!force && fs === lastFontSize && widths.length) return;
    lastFontSize = fs;
    heroRot.classList.add('is-measuring');
    widths = words.map((w) => Math.ceil(w.getBoundingClientRect().width * 10) / 10);
    if (widths[idx]) heroRot.style.width = `${widths[idx]}px`;
    heroRot.classList.add('is-armed');
    void heroRot.offsetWidth;
    heroRot.classList.remove('is-measuring');
  };

  const step = () => {
    if (stillness.matches || document.hidden || !inView || words.length < 2) return;
    const prev = words[idx];
    idx = (idx + 1) % words.length;
    const next = words[idx];

    // Stage incoming word below the baseline with zero transition
    next.classList.remove('is-exit', 'is-current');
    next.classList.add('is-enter');
    void next.offsetWidth;

    // Lift outgoing word cleanly while gliding the slot width & incoming word in lockstep
    prev.classList.remove('is-current');
    prev.classList.add('is-exit');
    if (widths[idx]) heroRot.style.width = `${widths[idx]}px`;

    requestAnimationFrame(() => {
      next.classList.remove('is-enter');
      next.classList.add('is-current');
    });

    // Reset exiting word once its exit completes so it's ready for the next cycle
    setTimeout(() => {
      if (!prev.classList.contains('is-current')) {
        prev.classList.remove('is-exit');
      }
    }, 460);
  };

  const stopTimer = () => {
    if (timer) { clearInterval(timer); timer = null; }
  };
  const startTimer = () => {
    stopTimer();
    if (stillness.matches || document.hidden || !inView) return;
    timer = setInterval(step, 3050);
  };

  const init = () => {
    measure(true);
    const heroSection = $('.hm-hero');
    if (typeof ResizeObserver === 'function' && heroSection) {
      new ResizeObserver(() => measure(false)).observe(heroSection);
    } else {
      window.addEventListener('resize', () => measure(false), { passive: true });
    }
    if (typeof IntersectionObserver === 'function') {
      new IntersectionObserver((entries) => {
        inView = entries[0]?.isIntersecting ?? true;
        if (inView) startTimer();
        else stopTimer();
      }, { threshold: 0.15 }).observe(heroRot);
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stopTimer();
      else startTimer();
    });
    stillness.addEventListener?.('change', () => {
      if (stillness.matches) {
        stopTimer();
        words.forEach((w, i) => {
          w.classList.remove('is-enter', 'is-exit', 'is-current');
          if (i === 0) w.classList.add('is-current');
        });
        idx = 0;
        measure();
      } else {
        startTimer();
      }
    });
    startTimer();
  };

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(init);
  } else {
    init();
  }
}

/* ── 3. Interactive Reticulum Cut-a-Link Router (with Wire-Chewing Rat) ── */
const retCard = $('[data-reticulum]');
if (retCard) {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const LINKS = ['internet', 'wifi', 'ble', 'lora'];
  const cut = new Set();
  const hops = $$('.hm-hop[data-hop]', retCard);
  const paths = $$('.hm-ret-path[data-path]', retCard);
  const pulsesLayer = $('#retPulses');
  const retSvg = pulsesLayer?.ownerSVGElement || $('.hm-ret-svg', retCard);
  const isRetSvgRendered = () => Boolean(
    retSvg &&
    getComputedStyle(retSvg).display !== 'none' &&
    retSvg.getBoundingClientRect().width > 0
  );
  const ratStage = $('#retRatStage');
  const sparksSvg = $('#retSparksSvg');
  const ratEl = $('#retRat');
  const ratFlip = $('#retRatFlip');
  const ratTorso = $('#retRatTorso');
  const ratHead = $('#retRatHead');
  const ratTail = $('#retRatTail');
  const ratLegB = $('#retRatLegB');
  const ratLegF = $('#retRatLegF');
  const nodeLeft = $('.hm-ret-node--left', retCard);
  const nodeRight = $('.hm-ret-node--right', retCard);
  const bridgeEl = $('#retBridge', retCard);
  const bridgeOutLane = bridgeEl ? $('.hm-ret-blane--out', bridgeEl) : null;
  const bridgeInLane = bridgeEl ? $('.hm-ret-blane--in', bridgeEl) : null;
  const bridgePulses = bridgeEl ? $('#retBridgePulses', bridgeEl) : null;
  const dotEl = $('.hm-ret-dot', retCard);
  const badgeEl = $('#retBadge');
  const explainEl = $('#retExplain');
  const resetBtn = $('#retReset');
  const offlineNote = $('#retOfflineNote');
  const noteRestoreBtn = $('#retNoteRestore');

  const COPY = {
    internet: ['Routing via Internet', 'Connects to the mesh over your existing internet connection.'],
    wifi: ['Rerouted via Local Wi-Fi', 'Finds peers on the same local network automatically.'],
    ble: ['Rerouted via Bluetooth', 'Talks directly to nearby phones and laptops.'],
    lora: ['Rerouted via LoRa Radio', `Sends packets over long-range radio up to several ${distanceUnit}.`],
    offline: ['Disconnected', 'Messages queue locally on your device and sync automatically once any link returns.']
  };

  // Serene, unhurried per-transport glide
  const PROFILE = {
    internet: { dur: [3200, 3800], dash: 54, rest: [2800, 4400] },
    wifi:     { dur: [2700, 3200], dash: 58, rest: [2600, 4200] },
    ble:      { dur: [3800, 4500], dash: 46, rest: [3000, 4600] },
    lora:     { dur: [5200, 6100], dash: 38, rest: [3400, 5200] }
  };

  const rand = (lo, hi) => lo + Math.random() * (hi - lo);

  let activeKey = 'internet';
  let activePathEl = null;
  let activeHopEl = null;
  let inViewport = true;
  let flowToken = 0;
  let lastPattern = -1;
  let ratToken = 0;
  let ratRaf = 0;
  let pendingCutKey = null;
  const timers = new Set();
  const livePackets = new Set();

  function after(ms, fn) {
    const id = setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
    return id;
  }

  function clearTimers() {
    timers.forEach((id) => clearTimeout(id));
    timers.clear();
  }

  function clearPackets() {
    livePackets.forEach(({ el, anims }) => {
      anims.forEach((a) => a.cancel());
      el.remove();
    });
    livePackets.clear();
    nodeLeft?.classList.remove('is-rx', 'is-rx-in');
    nodeRight?.classList.remove('is-rx', 'is-rx-in');
    bridgeOutLane?.classList.remove('is-live');
    bridgeInLane?.classList.remove('is-live');
    hops.forEach((h) => h.classList.remove('is-passing'));
  }

  function flashNode(node, cls, token) {
    if (!node) return;
    node.classList.remove('is-rx', 'is-rx-in');
    void node.offsetWidth;
    node.classList.add(cls);
    after(560, () => {
      if (token !== flowToken) return;
      node.classList.remove(cls);
    });
  }

  function flashHop(hop, token) {
    if (!hop) return;
    hop.classList.add('is-passing');
    after(440, () => {
      if (token !== flowToken) return;
      hop.classList.remove('is-passing');
    });
  }

  function spawnWireSparks(px, py, count = 5, burst = false) {
    if (!sparksSvg || stillness.matches) return;
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI + (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const r1 = burst ? 4 : 2.5;
      const r2 = (burst ? 16 : 9) + Math.random() * (burst ? 9 : 4);
      const line = document.createElementNS(SVG_NS, 'line');
      line.setAttribute('class', `hm-wire-spark${burst && i % 2 === 0 ? ' is-hot' : ''}`);
      line.setAttribute('x1', (px + Math.cos(ang) * r1).toFixed(1));
      line.setAttribute('y1', (py + Math.sin(ang) * r1).toFixed(1));
      line.setAttribute('x2', (px + Math.cos(ang) * r2).toFixed(1));
      line.setAttribute('y2', (py + Math.sin(ang) * r2).toFixed(1));
      sparksSvg.append(line);
      line.style.transformBox = 'fill-box';
      line.style.transformOrigin = 'center';
      const a = line.animate(
        [
          { opacity: 1, transform: 'scale(0.5)' },
          { opacity: 0.9, transform: 'scale(1.15)', offset: 0.45 },
          { opacity: 0, transform: 'scale(1.5)' }
        ],
        { duration: burst ? 480 : 310, delay: i * 18, easing: 'cubic-bezier(.16, .84, .32, 1)', fill: 'forwards' }
      );
      a.finished.finally(() => line.remove()).catch(() => line.remove());
    }
  }

  function setRatArticulation({
    x,
    y,
    slopeDeg = 0,
    flipX = 1,
    sx = 1,
    sy = 1,
    headDeg = 0,
    legBDeg = 0,
    legFDeg = 0,
    tailWave = 0,
    tailLift = 0,
    opacity = 1
  }) {
    if (!ratEl) return;
    ratEl.style.opacity = opacity.toFixed(3);
    ratEl.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${slopeDeg.toFixed(1)}deg)`;
    if (ratFlip) ratFlip.setAttribute('transform', `scale(${flipX.toFixed(3)} 1)`);
    if (ratTorso) ratTorso.setAttribute('transform', `scale(${sx.toFixed(3)} ${sy.toFixed(3)})`);
    if (ratHead) ratHead.setAttribute('transform', `translate(6.5 -2.8) rotate(${headDeg.toFixed(1)})`);
    if (ratLegB) ratLegB.setAttribute('transform', `rotate(${legBDeg.toFixed(1)} -7 3)`);
    if (ratLegF) ratLegF.setAttribute('transform', `rotate(${legFDeg.toFixed(1)} 4 3)`);
    if (ratTail) {
      const midY = (2.8 + tailWave * 3.4 - tailLift * 2.5).toFixed(1);
      const tipY = (-0.5 - tailWave * 4.2 - tailLift * 5.2).toFixed(1);
      const tipX = (-26.5 + Math.abs(tailWave) * 1.4).toFixed(1);
      ratTail.setAttribute('d', `M -10 2.2 Q -18 ${midY} ${tipX} ${tipY}`);
    }
  }

  function stopRat(commitPending = false) {
    ratToken++;
    if (ratRaf) {
      cancelAnimationFrame(ratRaf);
      ratRaf = 0;
    }
    if (commitPending && pendingCutKey && !cut.has(pendingCutKey)) {
      cut.add(pendingCutKey);
      renderReticulum(true);
    }
    pendingCutKey = null;
    if (ratEl) ratEl.style.opacity = '0';
  }

  /** Fluid 1:1 articulated rat: bounds onto the wire, sniffs & chews 3x with sparks, snaps wire, agilely hops & scurries off. */
  function chewAndCut(linkKey) {
    if (stillness.matches || !ratEl || !ratStage) {
      cut.add(linkKey);
      renderReticulum(true);
      return;
    }

    const pathEl = paths.find((p) => p.dataset.path === linkKey);
    const hopEl = hops.find((h) => h.dataset.hop === linkKey);
    const svgEl = pathEl?.ownerSVGElement;
    let svgVisible = Boolean(
      svgEl &&
      getComputedStyle(svgEl).display !== 'none' &&
      svgEl.getBoundingClientRect().width > 0
    );

    stopRat(true);
    const myToken = ratToken;
    pendingCutKey = linkKey;
    let snapped = false;
    let spark1 = false;
    let spark2 = false;

    const commitCut = () => {
      if (snapped) return;
      snapped = true;
      pendingCutKey = null;
      cut.add(linkKey);
      renderReticulum(true);
    };

    const stageRect = ratStage.getBoundingClientRect();
    const stageW = stageRect.width || 600;
    const stageH = stageRect.height || 224;

    // Internet & Bluetooth chew out from You (left); Local Wi-Fi & LoRa Radio chew out from Alice (right)
    const fromAlice = linkKey === 'wifi' || linkKey === 'lora';
    const dir = fromAlice ? -1 : 1;

    // Sample pixel-accurate position + true pixel-space tangent angle (immune to preserveAspectRatio="none" stretch!)
    let totalLen = 100;
    if (svgVisible) {
      try {
        totalLen = pathEl.getTotalLength();
        if (!totalLen) svgVisible = false;
      } catch {
        svgVisible = false;
      }
    }
    const startS = fromAlice ? totalLen * 0.97 : totalLen * 0.03;
    const exitS = fromAlice ? totalLen * 0.985 : totalLen * 0.015;

    // Solve biteS dynamically in open wire space between You/Alice and the center interface button
    // so the rat's snout never chews on top of the middle hop pill on narrower desktop/tablet viewports.
    let biteS = fromAlice ? totalLen * 0.765 : totalLen * 0.235;
    if (svgVisible && hopEl) {
      const hopRect = hopEl.getBoundingClientRect();
      const hopLeft = Math.max(0, hopRect.left - stageRect.left);
      const hopRight = Math.min(stageW, hopRect.right - stageRect.left);
      const snoutClearance = 30;
      const targetPx = fromAlice
        ? Math.min(stageW - 22, Math.max(hopRight + snoutClearance, hopRight + (stageW - hopRight) * 0.44))
        : Math.max(22, Math.min(hopLeft - snoutClearance, hopLeft * 0.56));
      const targetSvgX = (targetPx / stageW) * 600;
      let lo = 0;
      let hi = totalLen;
      try {
        for (let iter = 0; iter < 14; iter++) {
          const mid = (lo + hi) * 0.5;
          if (pathEl.getPointAtLength(mid).x < targetSvgX) lo = mid;
          else hi = mid;
        }
        biteS = (lo + hi) * 0.5;
      } catch {
        svgVisible = false;
      }
    }
    const hopTopY = hopEl ? hopEl.offsetTop + 1 : 24;
    const hopStartX = fromAlice ? Math.round(stageW - 8) : 8;
    const hopBiteX = fromAlice
      ? Math.min(stageW - 88, Math.round(stageW * 0.66))
      : Math.max(88, Math.round(stageW * 0.34));
    const hopExitX = fromAlice ? Math.round(stageW - 6) : 6;

    const samplePoint = (u01, returning = false) => {
      if (svgVisible) {
        try {
          const s = returning
            ? biteS + (exitS - biteS) * u01
            : startS + (biteS - startS) * u01;
          const clamped = Math.max(0, Math.min(totalLen, s));
          const p = pathEl.getPointAtLength(clamped);
          const p2 = pathEl.getPointAtLength(Math.min(totalLen, clamped + 2.5));
          const p1 = clamped + 2.5 > totalLen ? pathEl.getPointAtLength(Math.max(0, clamped - 2.5)) : p;
          const px = (p.x / 600) * stageW;
          const py = (p.y / 220) * stageH;
          const dx = ((p2.x - p1.x) / 600) * stageW;
          const dy = ((p2.y - p1.y) / 220) * stageH;
          return { x: px, y: py, deg: (Math.atan2(dy, dx) * 180) / Math.PI };
        } catch {
          svgVisible = false;
        }
      }
      // Mobile: scurry across top edge of the tapped hop card from the matching side
      const x = returning
        ? hopBiteX + (hopExitX - hopBiteX) * u01
        : hopStartX + (hopBiteX - hopStartX) * u01;
      return { x, y: hopTopY, deg: 0 };
    };

    const bitePt = samplePoint(1, false);
    const biteRad = (bitePt.deg * Math.PI) / 180;
    const biteNoseX = bitePt.x + dir * Math.cos(biteRad) * 20;
    const biteNoseY = bitePt.y + dir * Math.sin(biteRad) * 20 - 1;

    // Unhurried, expressive timing (~2.0s total)
    const tIn = 580;
    const tSniff = 160;
    const tChew = 560;
    const tPerk = 110;
    const tTurn = 140;
    const tOut = 470;
    const t0 = performance.now();

    const tick = (now) => {
      if (myToken !== ratToken) return;
      const dt = now - t0;
      const tSec = dt / 1000;

      if (dt < tIn) {
        // Phase 1: Agile bounding scurry onto the wire from You (left) or Alice (right)
        const u = dt / tIn;
        const ease = 1 - Math.pow(1 - u, 2.15);
        const pt = samplePoint(ease, false);
        const stride = u * Math.PI * 5.2;
        const bound = -Math.abs(Math.sin(stride)) * 5.2;
        const squash = Math.sin(stride * 2) * 0.065;
        setRatArticulation({
          x: pt.x,
          y: pt.y + bound,
          slopeDeg: pt.deg,
          flipX: dir,
          sx: 1 + squash,
          sy: 1 - squash * 0.9,
          headDeg: -7 + Math.sin(stride) * 6,
          legBDeg: Math.sin(stride) * 30,
          legFDeg: -Math.sin(stride) * 34,
          tailWave: Math.sin(tSec * 15),
          tailLift: 0.15,
          opacity: Math.min(1, u * 4.5)
        });
      } else if (dt < tIn + tSniff) {
        // Phase 2a: Plant feet & lean nose curiously down to sniff wire
        const u = (dt - tIn) / tSniff;
        const ease = u * u * (3 - 2 * u);
        setRatArticulation({
          x: bitePt.x,
          y: bitePt.y + 0.5,
          slopeDeg: bitePt.deg,
          flipX: dir,
          sx: 1 + ease * 0.04,
          sy: 1 - ease * 0.04,
          headDeg: -5 + ease * 20,
          legBDeg: -8 * ease,
          legFDeg: 10 * ease,
          tailWave: Math.sin(tSec * 11) * 0.7,
          tailLift: 0.35 + ease * 0.3,
          opacity: 1
        });
      } else if (dt < tIn + tSniff + tChew) {
        // Phase 2b: Three lively, unmistakable rhythmic chomps with escalating sparks
        const u = (dt - tIn - tSniff) / tChew;
        const wave = Math.sin(u * Math.PI * 6); // 3 full chomp peaks
        const biteDown = Math.max(0, wave);

        setRatArticulation({
          x: bitePt.x + dir * biteDown * 1.4,
          y: bitePt.y + biteDown * 1.5,
          slopeDeg: bitePt.deg,
          flipX: dir,
          sx: 1.03 + biteDown * 0.06,
          sy: 0.96 - biteDown * 0.06,
          headDeg: 10 + biteDown * 18,
          legBDeg: -12,
          legFDeg: 14,
          tailWave: Math.sin(tSec * 24) * 1.15,
          tailLift: 0.85,
          opacity: 1
        });

        if (!spark1 && u >= 0.2) {
          spark1 = true;
          spawnWireSparks(biteNoseX, biteNoseY, 3, false);
        }
        if (!spark2 && u >= 0.52) {
          spark2 = true;
          spawnWireSparks(biteNoseX, biteNoseY, 4, false);
        }
        if (!snapped && u >= 0.8) {
          spawnWireSparks(biteNoseX, biteNoseY, 8, true);
          commitCut();
        }
      } else if (dt < tIn + tSniff + tChew + tPerk) {
        // Phase 2c: Brief proud head-up beat right after snapping the wire
        const u = (dt - tIn - tSniff - tChew) / tPerk;
        setRatArticulation({
          x: bitePt.x,
          y: bitePt.y - Math.sin(u * Math.PI) * 2,
          slopeDeg: bitePt.deg,
          flipX: dir,
          sx: 0.97,
          sy: 1.04,
          headDeg: 10 - u * 24,
          legBDeg: -4,
          legFDeg: 6,
          tailWave: Math.sin(tSec * 20) * 1.1,
          tailLift: 1,
          opacity: 1
        });
      } else if (dt < tIn + tSniff + tChew + tPerk + tTurn) {
        // Phase 3a: Agile little hop-turn back toward origin side
        const u = (dt - tIn - tSniff - tChew - tPerk) / tTurn;
        const hop = -Math.sin(u * Math.PI) * 7;
        const flipX = dir * (1 - 2 * (u * u * (3 - 2 * u)));
        setRatArticulation({
          x: bitePt.x,
          y: bitePt.y + hop,
          slopeDeg: bitePt.deg * (svgVisible ? (1 - u * 0.2) : 0),
          flipX: Math.abs(flipX) < 0.08 ? (flipX < 0 ? -0.08 : 0.08) : flipX,
          sx: 0.94,
          sy: 1.08,
          headDeg: -10,
          legBDeg: 18,
          legFDeg: -18,
          tailWave: Math.sin(tSec * 18),
          tailLift: 0.6,
          opacity: 1
        });
      } else if (dt < tIn + tSniff + tChew + tPerk + tTurn + tOut) {
        // Phase 3b: Scurry briskly back into origin side with flowing tail & fading edge
        const u = (dt - tIn - tSniff - tChew - tPerk - tTurn) / tOut;
        const ease = u * u * (3 - 2 * u);
        const pt = samplePoint(ease, true);
        const stride = u * Math.PI * 5;
        const bound = -Math.abs(Math.sin(stride)) * 5.2;
        const squash = Math.sin(stride * 2) * 0.07;
        setRatArticulation({
          x: pt.x,
          y: pt.y + bound,
          slopeDeg: pt.deg,
          flipX: -dir,
          sx: 1 + squash,
          sy: 1 - squash * 0.9,
          headDeg: -6 + Math.sin(stride) * 5,
          legBDeg: Math.sin(stride) * 32,
          legFDeg: -Math.sin(stride) * 34,
          tailWave: Math.sin(tSec * 18),
          tailLift: 0.25,
          opacity: Math.max(0, 1 - Math.max(0, (u - 0.68) / 0.32))
        });
      } else {
        if (!snapped) commitCut();
        ratEl.style.opacity = '0';
        ratRaf = 0;
        return;
      }
      ratRaf = requestAnimationFrame(tick);
    };

    ratRaf = requestAnimationFrame(tick);
  }

  function launchPacket({ dir = 'out', ack = false }, token, onArrive) {
    if (!activeKey || !activePathEl || token !== flowToken) return;
    const prof = PROFILE[activeKey] || PROFILE.internet;
    const dash = Math.round(prof.dash * (ack ? 0.56 : 1));
    const maxOp = ack ? 0.72 : (dir === 'in' ? 0.88 : 0.96);
    const dur = Math.round(rand(prof.dur[0], prof.dur[1]) * (ack ? 0.92 : 1));

    if (pulsesLayer && isRetSvgRendered()) {
      const d = activePathEl.getAttribute('d');
      const mod = `is-${dir}${ack ? ' is-ack' : ''}`;
      const g = document.createElementNS(SVG_NS, 'g');
      const glow = document.createElementNS(SVG_NS, 'path');
      glow.setAttribute('class', `hm-ret-pulse-glow ${mod}`);
      glow.setAttribute('d', d);
      const core = document.createElementNS(SVG_NS, 'path');
      core.setAttribute('class', `hm-ret-pulse ${mod}`);
      core.setAttribute('d', d);
      g.append(glow, core);
      pulsesLayer.append(g);

      let len = 0;
      try {
        len = core.getTotalLength();
      } catch {
        len = 0;
      }

      if (len > 0) {
        const dashArray = `${dash} ${len + dash * 2}`;
        glow.style.strokeDasharray = dashArray;
        core.style.strokeDasharray = dashArray;
        const fromOff = dir === 'out' ? dash + 6 : -len - 6;
        const toOff = dir === 'out' ? -len - 6 : dash + 6;
        const moveOpts = { duration: dur, easing: 'cubic-bezier(.42, 0, .58, 1)', fill: 'forwards' };

        const aGlowMove = glow.animate({ strokeDashoffset: [fromOff, toOff] }, moveOpts);
        const aMove = core.animate({ strokeDashoffset: [fromOff, toOff] }, moveOpts);
        const aFade = g.animate(
          [
            { opacity: 0, offset: 0 },
            { opacity: maxOp, offset: 0.16 },
            { opacity: maxOp, offset: 0.84 },
            { opacity: 0, offset: 1 }
          ],
          { duration: dur, easing: 'ease-in-out', fill: 'forwards' }
        );

        const record = { el: g, anims: [aGlowMove, aMove, aFade] };
        livePackets.add(record);
        const cleanup = () => {
          livePackets.delete(record);
          g.remove();
        };
        aMove.finished.finally(cleanup).catch(cleanup);
      } else {
        g.remove();
      }
    }

    // Mobile directional bridge pulse: soft feathered glow gliding calmly along the straight arrow
    if (bridgeEl && bridgePulses && getComputedStyle(bridgeEl).display !== 'none') {
      const lane = dir === 'out' ? bridgeOutLane : bridgeInLane;
      if (lane) {
        const y = dir === 'out' ? 6.5 : 15.5;
        const fromX = dir === 'out' ? 5 : 39;
        const toX = dir === 'out' ? 38.5 : 5.5;
        const glow = document.createElementNS(SVG_NS, 'ellipse');
        glow.setAttribute('class', `hm-ret-bglow is-${dir}`);
        glow.setAttribute('cx', '0');
        glow.setAttribute('cy', String(y));
        glow.setAttribute('rx', ack ? '6.5' : '9.5');
        glow.setAttribute('ry', ack ? '2.4' : '3.2');
        bridgePulses.append(glow);
        lane.classList.add('is-live');
        const bAnim = glow.animate(
          [
            { transform: `translateX(${fromX}px)`, opacity: 0 },
            { opacity: maxOp, offset: 0.24 },
            { opacity: maxOp, offset: 0.76 },
            { transform: `translateX(${toX}px)`, opacity: 0 }
          ],
          { duration: dur, easing: 'cubic-bezier(.42, 0, .58, 1)', fill: 'forwards' }
        );
        const bRecord = { el: glow, anims: [bAnim] };
        livePackets.add(bRecord);
        const doneBridge = () => {
          livePackets.delete(bRecord);
          glow.remove();
          if (!bridgePulses.querySelector(`.is-${dir}`)) lane.classList.remove('is-live');
        };
        bAnim.finished.finally(doneBridge).catch(doneBridge);
      }
    }

    const hopSnap = activeHopEl;
    after(Math.round(dur * 0.45), () => {
      if (token !== flowToken) return;
      flashHop(hopSnap, token);
    });

    after(Math.round(dur * 0.92), () => {
      if (token !== flowToken) return;
      flashNode(dir === 'out' ? nodeRight : nodeLeft, dir === 'out' ? 'is-rx' : 'is-rx-in', token);
      onArrive?.();
    });
  }

  function pickExchange() {
    let idx = Math.floor(Math.random() * 4);
    if (idx === lastPattern) idx = (idx + 1 + Math.floor(Math.random() * 3)) % 4;
    lastPattern = idx;
    if (idx === 0) {
      return [
        { dir: 'out', ack: false, waitAfter: rand(800, 1300) },
        { dir: 'in', ack: true }
      ];
    }
    if (idx === 1) {
      return [
        { dir: 'out', ack: false, waitAfter: rand(1150, 1800) },
        { dir: 'in', ack: false, waitAfter: rand(750, 1150) },
        { dir: 'out', ack: true }
      ];
    }
    if (idx === 2) {
      return [
        { dir: 'in', ack: false, waitAfter: rand(1050, 1700) },
        { dir: 'out', ack: false }
      ];
    }
    return [
      { dir: 'out', ack: false, waitAfter: rand(950, 1450) },
      { dir: 'in', ack: false }
    ];
  }

  function runExchange(steps, token) {
    if (token !== flowToken || stillness.matches || document.hidden || !inViewport) return;
    const stepAt = (i) => {
      if (token !== flowToken || stillness.matches || document.hidden || !inViewport) return;
      const step = steps[i];
      if (!step) {
        const prof = PROFILE[activeKey] || PROFILE.internet;
        after(Math.round(rand(prof.rest[0], prof.rest[1])), () => {
          runExchange(pickExchange(), token);
        });
        return;
      }
      if (step.overlapNext != null && steps[i + 1]) {
        launchPacket(step, token);
        after(Math.round(step.overlapNext), () => stepAt(i + 1));
      } else {
        launchPacket(step, token, () => {
          if (steps[i + 1]) {
            after(Math.round(step.waitAfter ?? 460), () => stepAt(i + 1));
          } else {
            stepAt(i + 1);
          }
        });
      }
    };
    stepAt(0);
  }

  function restartTraffic(immediate = false) {
    flowToken++;
    clearTimers();
    clearPackets();
    if (!activeKey || !activePathEl) return;

    if (stillness.matches) {
      if (pulsesLayer && isRetSvgRendered()) {
        const d = activePathEl.getAttribute('d');
        const g = document.createElementNS(SVG_NS, 'g');
        const staticGlow = document.createElementNS(SVG_NS, 'path');
        staticGlow.setAttribute('class', 'hm-ret-pulse-glow is-out');
        staticGlow.setAttribute('d', d);
        const staticPulse = document.createElementNS(SVG_NS, 'path');
        staticPulse.setAttribute('class', 'hm-ret-pulse is-out');
        staticPulse.setAttribute('d', d);
        g.append(staticGlow, staticPulse);
        pulsesLayer.append(g);
        try {
          const len = staticPulse.getTotalLength();
          if (len > 0) {
            const dashArray = `44 ${len + 88}`;
            const dashOffset = `${-len / 2}`;
            staticGlow.style.strokeDasharray = dashArray;
            staticGlow.style.strokeDashoffset = dashOffset;
            staticPulse.style.strokeDasharray = dashArray;
            staticPulse.style.strokeDashoffset = dashOffset;
            livePackets.add({ el: g, anims: [] });
          } else {
            g.remove();
          }
        } catch {
          g.remove();
        }
      }
      return;
    }
    if (document.hidden || !inViewport) return;

    const token = flowToken;
    if (immediate) {
      after(180, () => {
        runExchange([
          { dir: 'out', ack: false, waitAfter: 720 },
          { dir: 'in', ack: true }
        ], token);
      });
    } else {
      after(Math.round(rand(520, 960)), () => {
        runExchange(pickExchange(), token);
      });
    }
  }

  function renderReticulum(userTriggered = false) {
    activeKey = LINKS.find((k) => !cut.has(k)) || null;
    const offline = !activeKey;
    activeHopEl = null;
    hops.forEach((hop) => {
      const k = hop.dataset.hop;
      const isCut = cut.has(k);
      const isActive = k === activeKey;
      hop.classList.toggle('is-cut', isCut);
      hop.classList.toggle('is-active', isActive);
      if (hop.tagName === 'BUTTON') hop.setAttribute('aria-pressed', String(!isCut));
      if (isActive) activeHopEl = hop;
      const sub = $('small', hop);
      if (sub) {
        sub.dataset.orig ??= sub.textContent;
        sub.textContent = isCut ? 'Offline' : sub.dataset.orig;
      }
    });
    activePathEl = null;
    paths.forEach((p) => {
      const k = p.dataset.path;
      const isActive = k === activeKey;
      p.classList.toggle('is-cut', cut.has(k));
      p.classList.toggle('is-active', isActive);
      if (isActive) activePathEl = p;
    });
    const copyEntry = offline ? COPY.offline : COPY[activeKey];
    if (badgeEl) badgeEl.textContent = copyEntry[0];
    if (explainEl) explainEl.textContent = copyEntry[1];
    dotEl?.classList.toggle('is-offline', offline);
    if (offlineNote) offlineNote.hidden = !offline;
    if (resetBtn) resetBtn.hidden = cut.size === 0;
    if (offline) {
      flowToken++;
      clearTimers();
      clearPackets();
    } else {
      restartTraffic(userTriggered);
    }
  }

  const toggleLink = (k) => {
    if (cut.has(k)) {
      stopRat();
      cut.delete(k);
      renderReticulum(true);
    } else {
      chewAndCut(k);
    }
  };

  const restoreAll = () => {
    stopRat();
    cut.clear();
    renderReticulum(true);
  };

  hops.forEach((hop) => {
    if (hop.tagName === 'BUTTON') hop.addEventListener('click', () => toggleLink(hop.dataset.hop));
  });
  resetBtn?.addEventListener('click', restoreAll);
  noteRestoreBtn?.addEventListener('click', restoreAll);

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      const visible = entries.some((e) => e.isIntersecting);
      retCard.classList.toggle('is-offscreen', !visible);
      if (visible === inViewport) return;
      inViewport = visible;
      if (visible) restartTraffic(false);
      else {
        flowToken++;
        clearTimers();
        clearPackets();
        stopRat();
      }
    }, { rootMargin: '180px 0px' });
    io.observe(retCard);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      flowToken++;
      clearTimers();
      clearPackets();
      stopRat();
    } else if (inViewport) {
      restartTraffic(false);
    }
  });
  stillness.addEventListener('change', () => {
    stopRat();
    renderReticulum(false);
  });

  renderReticulum(false);
}

/* ── 4. Background SVG route lines + spring scroll light ── */
const heroWin = $('.hm-hero__stage .ui-win');
const startCard = $('#hmStartCard');
if (heroWin && startCard) {
  const NS = 'http://www.w3.org/2000/svg';
  const make = (tag, cls, parent) => {
    const el = document.createElementNS(NS, tag);
    if (cls) el.setAttribute('class', cls);
    parent?.append(el);
    return el;
  };
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const svg = make('svg', 'hm-route');
  svg.setAttribute('aria-hidden', 'true');
  const lines = make('g', 'hm-route__lines', svg);
  const lights = make('g', '', svg);
  document.body.prepend(svg);

  const QUARTER = Math.PI / 2;
  const READ_AT = 0.66;
  const STIFFNESS = 2.7;
  const CUSHION = 0.28;
  const TOP_SPEED_V = 620;
  const TOP_SPEED_H = 1150;
  const TAIL_LAG = 0.22;
  const TAIL_MAX = 220;
  const MAIN_LINE = [0, 1, -1, 1, 0];

  function trace(x, y) {
    const segs = [];
    let angle = QUARTER;
    let length = 0;
    const at = (seg, d) => {
      if (!seg.r) return [seg.x + Math.cos(seg.angle) * d, seg.y + Math.sin(seg.angle) * d];
      const a = seg.a + (seg.dir * d) / seg.r;
      return [seg.cx + Math.cos(a) * seg.r, seg.cy + Math.sin(a) * seg.r];
    };
    const push = (seg, len) => {
      segs.push({ ...seg, from: length, len });
      length += len;
      [x, y] = at(seg, len);
    };
    const find = (s) => segs.find((seg) => s <= seg.from + seg.len) ?? segs[segs.length - 1];
    return {
      segs,
      get x() { return x; },
      get y() { return y; },
      get length() { return length; },
      line(len) { if (len > 0) push({ x, y, angle }, len); },
      arc(r, by) {
        if (r <= 0.5) { angle += by; return; }
        const dir = Math.sign(by);
        const side = angle + dir * QUARTER;
        push({ cx: x + Math.cos(side) * r, cy: y + Math.sin(side) * r, a: side + Math.PI, r, dir }, r * Math.abs(by));
        angle += by;
      },
      point(s) {
        const seg = find(clamp(s, 0, length));
        return at(seg, clamp(s, 0, length) - seg.from);
      },
      slice(from, to) {
        const a = clamp(from, 0, length);
        const b = clamp(to, 0, length);
        let d = `M${this.point(a).map((n) => n.toFixed(2)).join(' ')}`;
        for (const seg of segs) {
          if (seg.from + seg.len <= a || seg.from >= b) continue;
          const end = at(seg, Math.min(seg.len, b - seg.from)).map((n) => n.toFixed(2)).join(' ');
          d += seg.r ? `A${seg.r} ${seg.r} 0 0 ${seg.dir > 0 ? 1 : 0} ${end}` : `L${end}`;
        }
        return d;
      },
      atHeight(h) {
        let lo = 0;
        let hi = length;
        for (let i = 0; i < 24; i++) {
          const mid = (lo + hi) / 2;
          if (this.point(mid)[1] < h) lo = mid;
          else hi = mid;
        }
        return lo;
      }
    };
  }

  function curve(points) {
    const n = points.length;
    const slope = [];
    for (let i = 0; i < n - 1; i++) slope.push((points[i + 1][1] - points[i][1]) / (points[i + 1][0] - points[i][0]));
    const m = points.map((_, i) => {
      if (i === 0 || i === n - 1) return 0;
      return (2 * slope[i - 1] * slope[i]) / (slope[i - 1] + slope[i] || 1);
    });
    return (x) => {
      if (x <= points[0][0]) return points[0][1];
      if (x >= points[n - 1][0]) return points[n - 1][1];
      const i = points.findIndex((p, k) => x < points[k + 1][0]);
      const w = points[i + 1][0] - points[i][0];
      const t = (x - points[i][0]) / w;
      const t2 = t * t;
      const t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * points[i][1] + (t3 - 2 * t2 + t) * w * m[i]
        + (3 * t2 - 2 * t3) * points[i + 1][1] + (t3 - t2) * w * m[i + 1];
    };
  }

  function makeLight(kind) {
    const g = make('g', `hm-light is-${kind}`, lights);
    g.setAttribute('opacity', '0');
    const packet = kind === 'packet';
    const makeTail = () => Array.from({ length: packet ? 1 : 10 }, (_, i) => {
      const p = make('path', '', g);
      if (!packet) p.setAttribute('stroke-width', (2.2 - i * 0.13).toFixed(2));
      return p;
    });
    const tail = makeTail();
    const front = kind === 'main' ? makeTail() : null;
    const halo = packet ? null : make('circle', 'is-halo', g);
    const core = packet ? null : make('circle', '', g);
    const spots = packet ? [] : [halo, core];
    return {
      remove: () => g.remove(),
      draw(route, from, to, alpha, extra = null) {
        g.setAttribute('opacity', alpha.toFixed(3));
        if (alpha < 0.004) return;
        tail.forEach((p, i) => {
          const end = to + ((from - to) * (i + 1)) / tail.length;
          p.setAttribute('d', Math.abs(end - to) < 0.2 ? '' : route.slice(Math.min(end, to), Math.max(end, to)));
        });
        if (front) {
          const fwd = extra?.front ?? to;
          front.forEach((p, i) => {
            const end = to + ((fwd - to) * (i + 1)) / front.length;
            p.setAttribute('d', Math.abs(end - to) < 0.2 ? '' : route.slice(Math.min(end, to), Math.max(end, to)));
          });
        }
        if (halo) {
          const hScale = 2.6 + (extra?.halo ?? 0);
          const hOp = 0.16 + (extra?.halo ?? 0) * 0.1;
          halo.style.setProperty('--halo-scale', hScale.toFixed(3));
          halo.style.setProperty('--halo-op', hOp.toFixed(3));
        }
        const [x, y] = route.point(to);
        spots.forEach((c) => c.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`));
      }
    };
  }

  let lanes = new Map();
  let main;
  let crossings = [];
  let goalAt;
  let shape = '';
  let viewH = 0;
  let origin = 0;
  let intro;

  function layout() {
    const width = document.documentElement.clientWidth;
    viewH = document.documentElement.clientHeight;
    if (width <= 680 || getComputedStyle(svg).display === 'none') {
      if (shape !== 'hidden') {
        shape = 'hidden';
        main = null;
        cancelBreath();
        breath = null;
        if (frame) { cancelAnimationFrame(frame); frame = 0; }
        lines.replaceChildren();
        others.forEach((o) => o.light.remove());
        others = [];
        pings.forEach((p) => p.el.remove());
        pings = [];
      }
      return false;
    }
    const box = (el) => {
      const b = el.getBoundingClientRect();
      return { x: b.left + b.width / 2, left: b.left, top: b.top + scrollY, bottom: b.bottom + scrollY };
    };
    const wrap = $('.hm-ret-sec .hm-wrap');
    if (!wrap) return false;
    const margin = wrap.getBoundingClientRect().left + parseFloat(getComputedStyle(wrap).paddingLeft);
    const small = margin < 40;
    const side = small ? 1 : 2;
    const gapX = small ? 0 : clamp(margin * 0.09, 7, 20);
    const gapY = small ? 7 : gapX;
    const turn = small ? 24 : Math.min(84, 40 + margin * 0.16);
    const left = margin / 2;
    const right = width - margin / 2;
    const heroAnchor = heroWin.getClientRects().length ? heroWin : $('.hm-hero__stage');
    if (!heroAnchor) return false;
    const start = box(heroAnchor);
    const end = box(startCard);
    const edges = $$('main > .hm-section').map((sec) => sec.getBoundingClientRect().top + scrollY);
    const finish = end.top + 20;
    const cols = [start.x];
    for (let i = 0; i < edges.length - 1; i++) cols.push(i % 2 === 0 ? right : left);
    cols.push(end.x);

    const key = [width, viewH, margin, start.x, start.bottom, end.x, finish, ...edges].map(Math.round).join();
    if (key === shape) return false;
    shape = key;

    const build = (pick) => {
      const p = trace(cols[0] + pick(0) * gapX, start.bottom - 40);
      const legs = [];
      const switches = [];
      edges.forEach((edge, n) => {
        const dx = cols[n + 1] - cols[n];
        const dir = Math.sign(dx) || 1;
        const x = pick(n) * gapX;
        const maxR = Math.max(8, Math.abs(dx) / 2 - Math.abs(x) - 4);
        const r1 = clamp(turn - dir * x, 6, maxR);
        const r2 = clamp(turn + dir * x, 6, maxR);
        const top = edge - dir * pick(n) * gapY - r1;
        const move = x - pick(Math.max(0, n - 1)) * gapX;
        if (move && top - p.y > 120) {
          const bend = Math.acos(clamp(1 - Math.abs(move) / 180, -1, 1));
          p.line((top - p.y) / 2 - 90 * Math.sin(bend));
          const from = p.length;
          p.arc(90, -Math.sign(move) * bend);
          p.arc(90, Math.sign(move) * bend);
          switches.push(p.slice(from, p.length));
        }
        p.line(Math.max(0, top - p.y));
        const from = p.length;
        if (Math.abs(dx) > 12) {
          p.arc(r1, -dir * QUARTER);
          p.line(Math.max(0, Math.abs(dx) - r1 - r2));
          p.arc(r2, dir * QUARTER);
        }
        legs.push([from, p.length]);
      });
      p.line(Math.max(0, finish - p.y));
      p.legs = legs;
      p.switches = switches;
      return p;
    };

    lanes = new Map();
    for (let i = -side; i <= side; i++) lanes.set(i, build(() => i));
    main = build((n) => MAIN_LINE[n % MAIN_LINE.length]);
    crossings = edges;

    const spread = clamp(viewH * 0.34, 150, 380);
    const home = Math.max(start.bottom - 40, viewH * READ_AT);
    const points = [[home, 0]];
    const pushPoint = (y) => {
      const prevY = points[points.length - 1][0];
      if (y <= prevY + 24) return;
      // Anchor midpoint on vertical runs so spline keeps steady 1:1 pace instead of surging
      if (y - prevY > 220) {
        const mid = (prevY + y) / 2;
        points.push([mid, main.atHeight(mid)]);
      }
      points.push([y, main.atHeight(y)]);
    };
    edges.forEach((edge, n) => {
      const before = n ? Math.min(spread, (edge - edges[n - 1]) / 2 - 30) : spread;
      const after = n < edges.length - 1 ? Math.min(spread, (edges[n + 1] - edge) / 2 - 30) : spread;
      if (edge - before > points[points.length - 1][0] + 40) pushPoint(edge - before);
      if (n < edges.length - 1) {
        const y = n ? edge + after : Math.max(edge + after, home + 420);
        if (y > points[points.length - 1][0] + 10) points.push([y, main.atHeight(y)]);
      }
    });
    // Finish arriving into #hmStartCard right as the download card settles fully into view (before footer)
    const maxY = Math.max(0, document.documentElement.scrollHeight - viewH) + viewH * READ_AT;
    const cardInView = end.bottom - viewH * (1 - READ_AT) + 8;
    const endPoint = Math.max(
      points[points.length - 1][0] + 40,
      Math.min(maxY - 24, Math.max(edges[edges.length - 1] + 48, cardInView))
    );
    points.push([endPoint, main.length]);
    goalAt = curve(points);
    origin = start.bottom;

    svg.setAttribute('width', width);
    svg.setAttribute('height', finish + 60);
    lines.replaceChildren();
    for (const [i, lane] of lanes) {
      lane.el = make('path', i === 1 ? 'is-dashed' : i === -2 ? 'is-dotted' : '', lines);
      lane.el.setAttribute('d', lane.slice(0, lane.length));
    }
    main.switches.forEach((d) => make('path', '', lines).setAttribute('d', d));
    return true;
  }

  function unroll(dt) {
    intro += dt;
    const bottom = scrollY + viewH + 40;
    let running = false;
    let i = 0;
    for (const lane of lanes.values()) {
      const t = scrollY > origin ? 1 : clamp((intro - 0.2 - 0.07 * i++) / 1.45, 0, 1);
      lane.drawn = lane.atHeight(bottom) * t * t * t * (10 - 15 * t + 6 * t * t);
      lane.el.setAttribute('d', lane.slice(0, t < 1 ? lane.drawn : lane.length));
      if (t < 1) running = true;
    }
    if (!running) {
      intro = null;
      scheduleBreath(1400);
    }
  }

  const me = { light: makeLight('main'), s: 0, v: 0, tail: 0, goal: 0, alpha: 0, lost: false };
  let others = [];
  let pings = [];
  const sentAt = [];
  let lastY = 0;
  let lastT = 0;
  let frame = 0;
  let breathTimer = 0;
  let breath = null;
  let lastDir = 1;
  let lastKind = -1;
  let ctaGlowed = false;
  const startCtaBtn = $('#card-primary-cta');

  function cancelBreath() {
    clearTimeout(breathTimer);
    breathTimer = 0;
  }

  function scheduleBreath(delayMs) {
    cancelBreath();
    if (stillness.matches || document.hidden || !main) return;
    breathTimer = setTimeout(triggerBreath, delayMs);
  }

  function emitPing(x, y, maxOpacity = 0.24) {
    const el = make('circle', 'hm-ping', lights);
    el.setAttribute('cx', x.toFixed(2));
    el.setAttribute('cy', y.toFixed(2));
    el.setAttribute('r', '3.75');
    el.setAttribute('opacity', String(maxOpacity));
    pings.push({ el, t: 0, duration: 1.15, maxOpacity });
  }

  function movePings(dt) {
    pings = pings.filter((p) => {
      p.t += dt;
      if (p.t >= p.duration) { p.el.remove(); return false; }
      const u = clamp(p.t / p.duration, 0, 1);
      const ease = 1 - Math.pow(1 - u, 3);
      p.el.setAttribute('r', (3.75 + ease * 10.5).toFixed(2));
      p.el.setAttribute('opacity', (p.maxOpacity * (1 - ease)).toFixed(3));
      return true;
    });
  }

  // Organic bloom-out (0..0.48) and silky quintic snap-back (0.48..1.0)
  function breathEnvelope(u) {
    if (u < 0.48) {
      const p = u / 0.48;
      return 1 - Math.pow(1 - p, 3);
    }
    const p = (u - 0.48) / 0.52;
    return 1 - p * p * p * (10 - 15 * p + 6 * p * p);
  }

  function triggerBreath() {
    breathTimer = 0;
    if (stillness.matches || document.hidden || !main) return;
    if (intro != null || me.lost) {
      scheduleBreath(900);
      return;
    }

    const [px, py] = main.point(me.s);
    const inView = py >= scrollY - 40 && py <= scrollY + viewH + 40;
    const isCalm = Math.abs(me.v) < 28 && Math.abs(me.goal - me.s) < 16;

    if (!isCalm) {
      scheduleBreath(900);
      return;
    }

    // Only breathe (and keep scheduling) while the dot is visibly resting on the active track
    if (!inView || me.s < 30 || me.s >= main.length - 18) return;

    if (!breath) {
      const r = Math.random();
      let kind = r < 0.48 ? 0 : r < 0.82 ? 1 : 2;
      if (kind === lastKind) kind = (kind + 1) % 3;
      lastKind = kind;

      if (kind === 0) {
        // Symmetrical soft spread in both directions along the track, then snap back
        const reach = 24 + Math.random() * 16;
        breath = {
          t: 0,
          dur: 1.7 + Math.random() * 0.45,
          fade: 1,
          backAmp: reach,
          frontAmp: reach,
          driftAmp: 0,
          haloAmp: 0.95 + Math.random() * 0.35
        };
      } else if (kind === 1) {
        // Gentle alternating one-sided peek (up or down, never repeatedly dripping down) + snap back
        lastDir = -lastDir;
        const reach = 28 + Math.random() * 18;
        breath = {
          t: 0,
          dur: 1.55 + Math.random() * 0.35,
          fade: 1,
          backAmp: lastDir < 0 ? reach : 8,
          frontAmp: lastDir > 0 ? reach : 8,
          driftAmp: lastDir * (4 + Math.random() * 3.5),
          haloAmp: 0.65 + Math.random() * 0.3
        };
      } else {
        // Quiet carrier breath: slow halo swell + faint ring, tiny symmetric track glow
        emitPing(px, py, 0.24);
        breath = {
          t: 0,
          dur: 2.0 + Math.random() * 0.4,
          fade: 1,
          backAmp: 14,
          frontAmp: 14,
          driftAmp: 0,
          haloAmp: 1.25
        };
      }
      wake();
    }

    // Irregular, unhurried organic spacing (3.4s – 6.8s)
    scheduleBreath(3400 + Math.random() * 3400);
  }

  function sendCrossing(n, now) {
    if (n === 0 || now - (sentAt[n] ?? -Infinity) < 12000) return;
    sentAt[n] = now;
    const free = [...lanes.keys()].filter((i) => i !== MAIN_LINE[n % MAIN_LINE.length]);
    const outer = [free[0], free[free.length - 1]];
    const add = (i, kind, delay, pace) => {
      const route = lanes.get(i);
      if (!route || !route.legs[n]) return;
      const [a, b] = route.legs[n];
      const reach = Math.min(180, viewH * 0.2);
      const ends = [Math.max(0, a - reach), Math.min(route.length, b + reach)];
      const time = clamp(Math.abs(ends[1] - ends[0]) / pace, 1.8, 4);
      others.push({ light: makeLight(kind), packet: kind === 'packet', route, ends, time, t: -delay, tail: ends[0] });
    };
    if (n === 1) {
      add(outer[0], 'other', 0, 620);
      add(outer[1], 'other', 0.5, 540);
    } else if (n === 2) {
      for (let i = 0; i < 5; i++) add(1, 'packet', i * 0.14, 600);
    } else if (n === 3) {
      add(outer[0], 'other', 0, 580);
      add(outer[1], 'other', 0.45, 560);
    } else {
      add(outer[0], 'other', 0, 600);
      add(outer[1], 'other', 0.35, 600);
    }
  }

  function moveOthers(dt) {
    others = others.filter((o) => {
      o.t += dt;
      if (o.t >= o.time) { o.light.remove(); return false; }
      if (o.t < 0) return true;
      const t = clamp(o.t / o.time, 0, 1);
      const s = o.ends[0] + (o.ends[1] - o.ends[0]) * t * t * t * (10 - 15 * t + 6 * t * t);
      o.tail += (s - o.tail) * (1 - Math.exp(-dt / TAIL_LAG));
      const fade = Math.min(clamp(t / 0.24, 0, 1), clamp((1 - t) / 0.24, 0, 1));
      const alpha = fade * fade * (3 - 2 * fade);
      const tail = o.packet
        ? s - Math.sign(o.ends[1] - o.ends[0]) * 9
        : s + clamp(o.tail - s, -220, 220);
      o.light.draw(o.route, tail, s, alpha);
      return true;
    });
  }

  function step(now) {
    if (document.hidden || !main) {
      frame = 0;
      lastT = 0;
      return;
    }
    const dt = lastT ? clamp((now - lastT) / 1000, 0.001, 0.05) : 1 / 60;
    const y = scrollY + viewH * READ_AT;
    const pace = Math.abs(y - lastY) / dt;
    if (intro != null) unroll(dt);
    const drawnCap = intro == null ? Infinity : Math.max(0, (lanes.get(0)?.drawn ?? 0) - 60);
    const goal = Math.min(goalAt(y), drawnCap);
    const last = lastY - viewH * READ_AT;
    lastT = now;
    lastY = y;

    crossings.forEach((edge, n) => {
      const line = edge - viewH * 0.94;
      if (last < line && scrollY >= line && pace < 4000) sendCrossing(n, now);
    });

    const height = main.point(me.s)[1];
    if (Math.abs(height - main.point(goal)[1]) > viewH * 1.15) me.lost = true;
    if (me.lost) {
      me.alpha *= Math.exp(-dt / 0.1);
      breath = null;
      if (me.alpha < 0.02 && pace < 700) {
        me.s = clamp(goal - Math.sign(goal - me.s) * 160, 0, main.length);
        me.goal = me.s;
        me.tail = me.s;
        me.v = 0;
        me.lost = false;
      }
    } else {
      me.alpha += (1 - me.alpha) * (1 - Math.exp(-dt / 0.34));
    }

    if (!me.lost) {
      const p0 = main.point(Math.max(0, me.s - 2));
      const p1 = main.point(Math.min(main.length, me.s + 2));
      const dx = Math.abs(p1[0] - p0[0]);
      const dy = Math.abs(p1[1] - p0[1]);
      const horiz = dx / (dx + dy || 1);
      const topSpeed = TOP_SPEED_V + (TOP_SPEED_H - TOP_SPEED_V) * horiz;
      const behind = clamp((Math.abs(height - main.point(goal)[1]) / viewH - 0.18) / 0.42, 0, 1);
      const hurry = behind * behind * (3 - 2 * behind);
      const pull = STIFFNESS * (1 + 0.45 * hurry);
      const reach = (2 * topSpeed * (1 + 0.25 * hurry)) / pull;
      me.goal += (goal - me.goal) * (1 - Math.exp(-dt / CUSHION));
      const target = me.s + clamp(me.goal - me.s, -reach, reach);
      const x = me.s - target;
      const k = (me.v + pull * x) * dt;
      const e = Math.exp(-pull * dt);
      me.s = target + (x + k) * e;
      me.v = (me.v - pull * k) * e;
      me.tail += (me.s - me.tail) * (1 - Math.exp(-dt / TAIL_LAG));
      me.tail = me.s + clamp(me.tail - me.s, -TAIL_MAX, TAIL_MAX);
    }

    // Advance subtle elastic spread-and-snap-back breath when resting
    let drawPos = me.s;
    let drawBack = me.tail;
    let extra = null;
    if (breath) {
      breath.t += dt;
      if (Math.abs(me.v) > 30 || Math.abs(goal - me.s) > 14) {
        breath.fade *= Math.exp(-dt / 0.12);
      }
      const u = clamp(breath.t / breath.dur, 0, 1);
      const amp = breathEnvelope(u) * breath.fade;
      if (u >= 1 || breath.fade < 0.02) {
        breath = null;
      } else {
        drawPos = clamp(me.s + breath.driftAmp * amp, 0, main.length);
        const backSpread = clamp(drawPos - breath.backAmp * amp, 0, main.length);
        const frontSpread = clamp(drawPos + breath.frontAmp * amp, 0, main.length);
        drawBack = Math.abs(me.tail - me.s) > Math.abs(backSpread - drawPos) ? me.tail : backSpread;
        extra = { front: frontSpread, halo: breath.haloAmp * amp };
      }
    }

    if (!ctaGlowed && intro == null && !me.lost && main && me.s >= main.length - 16) {
      ctaGlowed = true;
      if (startCtaBtn && !stillness.matches) {
        startCtaBtn.classList.add('is-arrived');
        const onGlowEnd = (e) => {
          if (e.animationName !== 'hm-cta-glow') return;
          startCtaBtn.classList.remove('is-arrived');
          startCtaBtn.removeEventListener('animationend', onGlowEnd);
        };
        startCtaBtn.addEventListener('animationend', onGlowEnd);
      }
    }

    const settled = !me.lost && !others.length && !pings.length && !breath && intro == null && me.alpha > 0.995
      && Math.abs(goal - me.s) < 0.05 && Math.abs(me.v) < 0.5 && Math.abs(me.tail - me.s) < 0.2;
    if (settled) me.tail = me.s;
    me.light.draw(main, drawBack, drawPos, me.alpha, extra);
    moveOthers(dt);
    movePings(dt);
    frame = settled ? 0 : requestAnimationFrame(step);
    if (settled) lastT = 0;
  }

  const wake = () => {
    if (document.hidden || stillness.matches || frame || !main) return;
    frame = requestAnimationFrame(step);
  };

  function refresh() {
    const seg = main?.segs.find((g) => me.s <= g.from + g.len);
    const index = main?.segs.indexOf(seg);
    const part = seg && seg.len ? (me.s - seg.from) / seg.len : 0;
    const count = main?.segs.length;
    if (!layout()) return;
    cancelBreath();
    breath = null;
    others.forEach((o) => o.light.remove());
    others = [];
    pings.forEach((p) => p.el.remove());
    pings = [];
    if (index === undefined) {
      if (!stillness.matches && origin > scrollY && origin < scrollY + viewH - 40) {
        intro = 0;
        lines.childNodes.forEach((p) => p.setAttribute('d', ''));
      } else if (scrollY + viewH * READ_AT > origin) {
        me.s = clamp(goalAt(scrollY + viewH * READ_AT) - 160, 0, main.length);
        me.tail = me.s;
        me.goal = me.s;
      }
      lastY = scrollY + viewH * READ_AT;
    } else {
      const next = main.segs[index];
      const s = next && count === main.segs.length
        ? next.from + part * next.len
        : goalAt(scrollY + viewH * READ_AT);
      me.tail += s - me.s;
      me.goal += s - me.s;
      me.s = s;
    }
    wake();
    scheduleBreath(2000);
  }

  stillness.addEventListener('change', () => {
    cancelBreath();
    breath = null;
    cancelAnimationFrame(frame);
    frame = 0;
    lastT = 0;
    wake();
    if (!stillness.matches) scheduleBreath(2000);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelBreath();
      breath = null;
      if (frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
      lastT = 0;
    } else if (main) {
      wake();
      scheduleBreath(2000);
    }
  });
  let refreshRaf = 0;
  const scheduleRefresh = () => {
    if (refreshRaf) return;
    refreshRaf = requestAnimationFrame(() => {
      refreshRaf = 0;
      refresh();
    });
  };
  new ResizeObserver(scheduleRefresh).observe(document.body);
  window.addEventListener('resize', scheduleRefresh, { passive: true });
  window.addEventListener('scroll', () => {
    if (document.hidden || !main) return;
    wake();
    // After scrolling pauses, let the dot rest briefly before its next calm breath
    if (!breath) scheduleBreath(2200 + Math.random() * 1600);
  }, { passive: true });
  document.fonts?.ready.then(scheduleRefresh);
}

/* ── 5. Layered Stack Showcase Tabs ─────────────────────── */
const showcase = $('[data-showcase]');
if (showcase) {
  const tabs = $$('.hm-rail-item', showcase);
  const panels = $$('.hm-panel', showcase);
  const viewportEl = $('.hm-viewport', showcase) || showcase;
  const titleEl = $('[data-stage-title]', showcase);
  const tagEl = $('[data-stage-tag]', showcase);
  const descEl = $('[data-stage-desc]', showcase);

  const AUTO_MS = 6000;
  let activeIdx = 0;
  let manualStopped = false;
  let inFullView = false;
  let autoTimer = 0;
  let startedAt = 0;
  let remaining = AUTO_MS;

  const stopTimer = () => {
    if (autoTimer) {
      clearTimeout(autoTimer);
      autoTimer = 0;
    }
  };

  const pauseTimer = () => {
    if (!autoTimer) return;
    remaining = Math.max(250, remaining - (performance.now() - startedAt));
    clearTimeout(autoTimer);
    autoTimer = 0;
  };

  const showTab = (tab, fromUser = false) => {
    const nextIdx = tabs.indexOf(tab);
    if (nextIdx >= 0) activeIdx = nextIdx;
    tabs.forEach((t) => {
      const active = t === tab;
      t.classList.toggle('is-active', active);
      t.setAttribute('aria-selected', String(active));
      t.tabIndex = active ? 0 : -1;
    });
    panels.forEach((panel) => {
      const active = panel.dataset.panel === tab.dataset.view;
      panel.classList.toggle('is-active', active);
      panel.setAttribute('aria-hidden', String(!active));
      panel.inert = !active;
    });
    if (titleEl) titleEl.textContent = $('.hm-rail-item__title', tab).textContent;
    if (tagEl) {
      const tag = $('.hm-layer-tag', tab)?.textContent?.trim() || '';
      tagEl.textContent = tag;
      tagEl.hidden = !tag;
    }
    if (descEl) descEl.textContent = $('.hm-rail-item__desc', tab).textContent;
    document.dispatchEvent(new CustomEvent('hm:showcase-tab', { detail: tab.dataset.view }));

    if (fromUser) {
      manualStopped = true;
      stopTimer();
      showcase.classList.remove('is-auto', 'is-paused');
    }
  };

  const syncAuto = () => {
    if (manualStopped || stillness.matches || !inFullView) {
      stopTimer();
      remaining = AUTO_MS;
      showcase.classList.remove('is-auto', 'is-paused');
      return;
    }
    if (document.hidden) {
      pauseTimer();
      showcase.classList.add('is-auto', 'is-paused');
      return;
    }
    showcase.classList.add('is-auto');
    showcase.classList.remove('is-paused');
    if (!autoTimer) {
      startedAt = performance.now();
      autoTimer = setTimeout(() => {
        autoTimer = 0;
        remaining = AUTO_MS;
        showTab(tabs[(activeIdx + 1) % tabs.length], false);
        syncAuto();
      }, remaining);
    }
  };

  tabs.forEach((tab) => tab.addEventListener('click', () => showTab(tab, true)));
  rove($('.hm-rail', showcase), tabs, (tab) => showTab(tab, true));

  document.addEventListener('visibilitychange', syncAuto);
  stillness.addEventListener('change', syncAuto);

  // Only start rotating once the stage (starting on Ratspeak Core) is in full view
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      const entry = entries[entries.length - 1];
      if (!entry) return;
      const targetH = entry.boundingClientRect.height || 1;
      const rootH = entry.rootBounds?.height || window.innerHeight;
      const needed = targetH > rootH * 0.9 ? 0.72 : 0.92;
      const full = entry.isIntersecting && entry.intersectionRatio >= needed;
      if (full === inFullView) return;
      inFullView = full;
      syncAuto();
    }, { threshold: [0, 0.25, 0.72, 0.92, 1] });
    io.observe(viewportEl);
  }

  showTab(tabs[0], false);
}

/* ── 6. OS-Aware Platform Lists ─────────────────────────── */
const desktopOsOrder =
  device === 'windows' ? ['Windows', 'macOS', 'Linux'] :
  device === 'linux'   ? ['Linux', 'macOS', 'Windows'] :
                         ['macOS', 'Windows', 'Linux'];
const mobileOsOrder =
  device === 'ios' ? ['iPhone', 'Android', 'GrapheneOS'] :
                     ['Android', 'iPhone', 'GrapheneOS'];

$$('[data-os-list="desktop"]').forEach((el) => { el.textContent = desktopOsOrder.join(', '); });
$$('[data-os-list="mobile"]').forEach((el) => { el.textContent = mobileOsOrder.join(', '); });

/* ── 7. FAQ Accordion + Copy Email ──────────────────────── */
const faqItems = $$('.hm-faq details').map((item) => {
  const summary = $('summary', item);
  let closing = false;
  let anim;

  const setOpen = (opening) => {
    if (stillness.matches) {
      item.open = opening;
      return;
    }
    const isEffectivelyOpen = item.open && !closing;
    if (opening === isEffectivelyOpen) return;
    const from = item.getBoundingClientRect().height;
    anim?.cancel();
    if (opening) item.open = true;
    closing = !opening;
    item.classList.toggle('is-closing', closing);
    const full = item.getBoundingClientRect().height;
    const shut = summary.getBoundingClientRect().height + 1;
    const to = opening ? full : shut;
    item.style.overflow = 'hidden';
    anim = item.animate({ height: [`${from}px`, `${to}px`] }, {
      duration: 220 + Math.min(180, Math.abs(to - from)),
      easing: 'cubic-bezier(.3, 0, .1, 1)'
    });
    anim.onfinish = () => {
      if (closing) item.open = false;
      closing = false;
      item.classList.remove('is-closing');
      item.style.overflow = '';
    };
  };

  return { item, summary, isOpening: () => !item.open || closing, setOpen };
});

faqItems.forEach((ctrl) => {
  ctrl.summary.addEventListener('click', (e) => {
    e.preventDefault();
    const opening = ctrl.isOpening();
    if (opening) {
      faqItems.forEach((other) => {
        if (other !== ctrl) other.setOpen(false);
      });
    }
    ctrl.setOpen(opening);
  });
});

const mailLink = $('#hmMailLink');
if (mailLink) {
  const isMobileMail = () => Boolean(
    navigator.userAgentData?.mobile
    || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
    || matchMedia('(pointer: coarse)').matches
  );
  if (!isMobileMail()) mailLink.title = 'Click to copy email';

  mailLink.addEventListener('click', async (e) => {
    if (isMobileMail() || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    const email = mailLink.dataset.email || 'mail@ratspeak.org';
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(email);
        copied = true;
      }
    } catch {}
    if (!copied) {
      const ta = document.createElement('textarea');
      ta.value = email;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
      document.body.append(ta);
      ta.select();
      try { copied = document.execCommand('copy'); } catch {}
      ta.remove();
    }
    if (!copied) {
      window.location.href = mailLink.href;
      return;
    }
    mailLink.classList.add('is-copied');
    clearTimeout(mailLink._copyTimer);
    mailLink._copyTimer = setTimeout(() => mailLink.classList.remove('is-copied'), 1800);
  });
}

/* ── 8. Real Live WebCrypto Reticulum + LXMF Demo ───────── */
const demoRoot = $('#demo');
const envEl = $('#env');
const envLog = $('#env-log');
const demoStatus = $('#demo-status');

if (demoRoot && envEl && envLog) {
  const ICON = {
    clock: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.8"/><polyline points="8 4.8 8 8.2 10.5 9.8"/></svg>',
    check: '<svg class="ic" aria-hidden="true"><use href="#i-check"/></svg>',
    ticks: '<svg class="ic" aria-hidden="true"><use href="#i-ticks"/></svg>',
    warn: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6"/><line x1="8" y1="5" x2="8" y2="8.5"/><circle cx="8" cy="11.2" r=".6" fill="currentColor" stroke="none"/></svg>'
  };
  const shortAddr = (bytes) => {
    const h = rns.hex(bytes);
    return `${h.slice(0, 8)}…${h.slice(-4)}`;
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const announce = (text) => { if (demoStatus) demoStatus.textContent = text; };

  const people = {};
  let queue = Promise.resolve();
  let yours = 0;
  let epoch = 0;
  const enqueue = (task) => {
    const e = epoch;
    queue = queue.then(() => e === epoch && task(e)).catch((err) => console.error(err));
    return queue;
  };

  function setState(row, state) {
    const el = $('.hm-bmeta', row);
    if (!el) return;
    const mod = state === 'Sending'
      ? ' is-sending'
      : state === 'Read'
        ? ' is-read'
        : state === 'Delivered'
          ? ' is-delivered'
          : state === 'Not verified'
            ? ' is-warning'
            : '';
    el.className = `hm-bmeta${mod}`;
    el.title = state;
    const icon = state === 'Sending'
      ? ICON.clock
      : state === 'Read'
        ? ICON.ticks
        : state === 'Not verified'
          ? ICON.warn
          : ICON.check;
    el.innerHTML = `${icon}<span class="sr-only">${state}</span>`;
  }

  let youStick = true;
  function scrollEnd(log) {
    requestAnimationFrame(() => {
      const target = Math.max(0, log.scrollHeight - log.clientHeight);
      if (target <= log.scrollTop + 1) return;
      log.scrollTo({ top: target, behavior: stillness.matches ? 'auto' : 'smooth' });
    });
  }

  function addBubble(person, kind, text, file = null, initialState = '') {
    if (person === people.you) youStick = true;
    const row = document.createElement('div');
    row.className = `hm-brow ${kind}`;
    const bubble = document.createElement('div');
    bubble.className = 'hm-bubble';
    if (file) {
      const att = document.createElement('span');
      att.className = 'hm-bfile';
      att.innerHTML = '<svg class="ic" aria-hidden="true"><use href="#i-file"/></svg><span><b></b><small></small></span>';
      $('b', att).textContent = file.name;
      $('small', att).textContent = file.size;
      bubble.append(att);
    }
    const body = document.createElement('span');
    body.className = 'hm-btext';
    body.textContent = text;
    bubble.append(body);
    if (kind === 'out') {
      const meta = document.createElement('span');
      meta.className = 'hm-bmeta';
      bubble.append(meta);
    }
    row.append(bubble);
    if (kind === 'out' && initialState) setState(row, initialState);
    person.log.append(row);
    scrollEnd(person.log);
    return row;
  }

  const peek = (() => {
    const slip = document.createElement('div');
    slip.className = 'hm-peek';
    slip.setAttribute('aria-hidden', 'true');
    slip.innerHTML = '<p class="hm-peek__head"><span></span><span></span><button type="button" class="hm-peek__close" aria-label="Close byte inspector">&times;</button></p><p class="hm-peek__val"></p>';
    envEl.append(slip);
    const closeBtn = $('.hm-peek__close', slip);
    const mobilePeek = window.matchMedia('(max-width: 720px)');
    const EDGE = 8;
    let cell = null;
    let via = '';
    let shut = 0;
    let follow = 0;
    let resizeRaf = 0;
    let muted = null;
    let pointer = '';

    function place() {
      if (getComputedStyle(slip).position === 'static') {
        slip.style.left = '';
        slip.style.top = '';
        return;
      }
      let x = 0;
      let y = 0;
      for (let el = cell; el && el !== envEl; el = el.offsetParent) {
        x += el.offsetLeft;
        y += el.offsetTop;
      }
      const w = slip.offsetWidth;
      const h = slip.offsetHeight;
      const gap = 8;
      const { top, bottom } = cell.getBoundingClientRect();
      const up = innerHeight - bottom < h + gap + 16 && top > h + gap + 16;
      const left = Math.max(EDGE, Math.min(x, envEl.clientWidth - EDGE - w));
      slip.style.left = `${left}px`;
      slip.style.top = `${up ? y - h - gap : y + cell.offsetHeight + gap}px`;
    }

    function show(c, how) {
      clearTimeout(shut);
      via = how;
      if (c === cell) return;
      cell?.classList.remove('is-peeked');
      cell = c;
      c.classList.add('is-peeked');
      const [key, note] = slip.firstChild.children;
      key.textContent = c.dataset.key;
      note.textContent = c.dataset.note;
      slip.lastChild.textContent = c.dataset.full;
      slip.setAttribute('aria-hidden', 'false');
      place();
      slip.getBoundingClientRect();
      slip.classList.add('is-open');
    }

    function hide() {
      clearTimeout(shut);
      cancelAnimationFrame(follow);
      if (resizeRaf) {
        cancelAnimationFrame(resizeRaf);
        resizeRaf = 0;
      }
      if (!cell) return;
      cell.classList.remove('is-peeked');
      cell = null;
      via = '';
      slip.classList.remove('is-open');
      slip.setAttribute('aria-hidden', 'true');
    }

    closeBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      hide();
    });

    const cellOf = (e) => e.target.closest?.('[data-full]');
    const rowCellOf = (e) => cellOf(e) || e.target.closest?.('.hm-log-row')?.querySelector('[data-full]');
    function leave(e) {
      if (e.pointerType !== 'mouse' || cell?.contains(e.relatedTarget)) return;
      const next = e.relatedTarget?.closest?.('[data-full]');
      if (next && envLog.contains(next)) {
        if (next !== muted) show(next, 'hover');
        return;
      }
      muted = null;
      if (via === 'hover') shut = setTimeout(hide, 140);
    }

    envLog.addEventListener('pointerover', (e) => {
      const c = cellOf(e);
      if (e.pointerType !== 'mouse' || !c || c === muted) return;
      show(c, c === cell ? via : 'hover');
    });
    envLog.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const c = cellOf(e);
      if (c && c !== muted && c !== cell) show(c, 'hover');
    });
    envLog.addEventListener('pointerout', leave);
    envLog.addEventListener('focusin', (e) => { const c = cellOf(e); if (c?.matches(':focus-visible')) show(c, 'focus'); });
    envLog.addEventListener('focusout', (e) => { if (e.target === cell && via !== 'hover') hide(); });
    envLog.addEventListener('pointerdown', (e) => { pointer = e.pointerType; });
    envLog.addEventListener('click', (e) => {
      const isTouch = pointer !== 'mouse' || mobilePeek.matches;
      const c = isTouch ? rowCellOf(e) : cellOf(e);
      if (!c || !isTouch) return;
      if (c === cell && via === 'tap') hide();
      else show(c, 'tap');
    });
    document.addEventListener('pointerdown', (e) => {
      if (!cell || cell.contains(e.target) || slip.contains(e.target)) return;
      if ((e.pointerType !== 'mouse' || mobilePeek.matches) && cell.closest('.hm-log-row')?.contains(e.target)) return;
      hide();
    }, true);
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !cell) return;
      muted = via === 'hover' ? cell : null;
      hide();
    });
    window.addEventListener('resize', () => {
      if (!cell || resizeRaf) return;
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        if (cell) place();
      });
    }, { passive: true });

    return {
      hide,
      moved() {
        if (!cell) return;
        if (!cell.isConnected || cell.closest('[inert]')) return hide();
        cancelAnimationFrame(follow);
        const until = performance.now() + 460;
        const track = () => { place(); if (performance.now() < until) follow = requestAnimationFrame(track); };
        track();
      }
    };
  })();

  let envPulseTimer = 0;

  function logPacket(packet) {
    const to = rns.hex(rns.destination(packet));
    const whose = to === rns.hex(people.alice.id.address)
      ? 'Alice’s address'
      : to === rns.hex(people.you.id.address)
        ? 'Your address'
        : 'Unknown address';
    const [, from, end] = rns.segments(packet)[2];
    const cipher = rns.hex(packet.slice(from, end));
    const row = document.createElement('li');
    row.className = 'hm-log-row';
    row.innerHTML = '<span class="hm-log-to"><b aria-hidden="true"></b><span class="sr-only"></span><small></small></span><span class="hm-log-from"><b aria-hidden="true">&bull;&bull;&bull;&bull;</b><span class="sr-only">From: hidden.</span><small aria-hidden="true">Hidden</small></span><span class="hm-log-in" tabindex="0" data-key="Inside" data-note="Encrypted"><span class="sr-only">Inside: </span><span aria-hidden="true"></span><small></small></span>';
    const cellTo = $('.hm-log-to', row);
    const cellIn = $('.hm-log-in', row);
    $('b', cellTo).textContent = shortAddr(rns.destination(packet));
    $('.sr-only', cellTo).textContent = `To: ${to},`;
    $('small', cellTo).textContent = whose;
    cellIn.dataset.full = cipher.match(/.{1,8}/g).join(' ');
    $('[aria-hidden]', cellIn).textContent = cipher.match(/../g).join(' ');
    $('small', cellIn).textContent = `${packet.length} B encrypted`;

    if (!stillness.matches) {
      for (const prev of envLog.querySelectorAll('.hm-log-row')) {
        prev.classList.remove('is-new', 'is-shift');
        prev.classList.add('is-shift');
        prev.addEventListener('animationend', () => prev.classList.remove('is-shift'), { once: true });
      }
      row.classList.add('is-new');
      row.addEventListener('animationend', () => row.classList.remove('is-new'), { once: true });
    }
    $('.hm-log-wait', envLog)?.remove();
    envLog.prepend(row);
    while (envLog.children.length > 6) envLog.lastChild.remove();
    const visibleRows = parseInt(getComputedStyle(envEl).getPropertyValue('--rows'), 10) || 3;
    for (const [i, r] of [...envLog.children].entries()) r.inert = i >= visibleRows;
    peek.moved();
    const relayLine = $('.hm-relay-line');
    if (!stillness.matches && !relayLine?.getClientRects().length) {
      envEl.classList.remove('is-rx');
      void envEl.offsetWidth;
      envEl.classList.add('is-rx');
      clearTimeout(envPulseTimer);
      envPulseTimer = setTimeout(() => envEl.classList.remove('is-rx'), 480);
    }
    return `Relay forwarded a ${packet.length}-byte encrypted packet to ${whose}.`;
  }

  function carry(outward, hop) {
    const line = $('.hm-relay-line');
    if (!line) return 0;
    const lane = $(outward ? '.lane-out' : '.lane-in', line);
    lane.classList.add('is-live');
    clearTimeout(lane.dim);
    lane.dim = setTimeout(() => lane.classList.remove('is-live'), hop + 360);
    if (stillness.matches || !line.getClientRects().length) return 0;
    const box = line.getBoundingClientRect();
    const card = envEl.getBoundingClientRect();
    const handsets = $$('#demo .hm-handset').map((h) => h.getBoundingClientRect());
    if (handsets.length < 2) return 0;
    const [a, b] = handsets;
    const xs = [a.right - 12, card.left + 14, card.right - 14, b.left + 12].map((x) => `translateX(${x - box.left}px)`);
    if (!outward) xs.reverse();
    const at = 0.36;
    const pkt = document.createElement('span');
    pkt.className = 'hm-packet';
    lane.append(pkt);
    pkt.animate([
      { transform: xs[0], easing: 'cubic-bezier(.45, 0, .9, .6)' },
      { transform: xs[1], offset: at },
      { transform: xs[2], offset: 0.62, easing: 'cubic-bezier(.1, .4, .55, 1)' },
      { transform: xs[3] }
    ], { duration: hop, fill: 'forwards' }).finished.finally(() => pkt.remove()).catch(() => {});
    return hop * at;
  }

  let offerSeq = 0;
  let offerSettle = 0;
  function offer(node) {
    const row = $('#chat-you .hm-reply-row');
    const inner = row ? $('.hm-reply-row__in', row) : null;
    if (!row || !inner) return;
    clearTimeout(offerSettle);
    const seq = ++offerSeq;
    if (node.classList.contains('is-get')) {
      inner.replaceChildren(node);
    } else {
      const wrap = document.createElement('div');
      wrap.className = 'hm-reply-wrap';
      const cue = document.createElement('span');
      cue.className = 'hm-reply-cue';
      cue.textContent = 'Tap to reply';
      wrap.append(cue, node);
      inner.replaceChildren(wrap);
    }
    row.inert = false;
    row.setAttribute('aria-hidden', 'false');
    row.classList.remove('is-settled');
    youStick = true;
    void row.offsetHeight;
    row.classList.add('is-open');
    if (stillness.matches) {
      row.classList.add('is-settled');
      people.you.log.scrollTop = people.you.log.scrollHeight;
    } else {
      offerSettle = setTimeout(() => {
        if (seq === offerSeq && row.classList.contains('is-open')) row.classList.add('is-settled');
      }, 300);
    }
  }

  function dropOffer(instant = false) {
    const row = $('#chat-you .hm-reply-row');
    const inner = row ? $('.hm-reply-row__in', row) : null;
    if (!row || !inner) return;
    clearTimeout(offerSettle);
    const seq = ++offerSeq;
    row.classList.remove('is-open', 'is-settled');
    row.inert = true;
    row.setAttribute('aria-hidden', 'true');
    if (instant || stillness.matches) {
      inner.replaceChildren();
    } else {
      offerSettle = setTimeout(() => {
        if (seq === offerSeq && !row.classList.contains('is-open')) inner.replaceChildren();
      }, 300);
    }
  }

  function replyChip(text) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'hm-reply-chip';
    chip.innerHTML = `<span>${text}</span><svg class="ic" aria-hidden="true"><use href="#i-arrow"/></svg>`;
    chip.setAttribute('aria-label', `Send: ${text}`);
    chip.addEventListener('click', () => {
      const kb = chip.matches(':focus-visible');
      dropOffer();
      if (kb) people.you.input.focus();
      talk(people.you, people.alice, text);
    });
    return chip;
  }

  function aliceSays(line, file = null) {
    enqueue(async (e) => {
      await wait(stillness.matches ? 150 : 680);
      if (e === epoch) await sendDemoMessage(people.alice, people.you, line, e, file);
    });
  }

  function react() {
    yours += 1;
    if (yours === 1) {
      aliceSays('Nice! Did you see the new plan?', { name: 'plan.md', size: '2.4 KB' });
      enqueue(async (e) => {
        await wait(stillness.matches ? 80 : 280);
        if (e === epoch) offer(replyChip('I’ll take a look!'));
      });
    } else if (yours === 2) {
      aliceSays('Thanks.');
      enqueue(async (e) => {
        await wait(stillness.matches ? 80 : 320);
        if (e !== epoch) return;
        const get = document.createElement('a');
        get.className = 'hm-reply-chip is-get';
        get.href = downloadPage;
        get.innerHTML = 'Download Ratspeak <span aria-hidden="true">→</span>';
        offer(get);
      });
    }
  }

  async function sendDemoMessage(from, to, text, e, file = null) {
    const row = addBubble(from, 'out', text, file, 'Sending');
    const packet = await rns.sealMessage(from.id, to.id, text);
    if (e !== epoch) return;
    setState(row, 'Sent');
    const hop = stillness.matches ? 260 : 760;
    const reach = carry(from === people.you, hop);
    await wait(reach);
    if (e !== epoch) return;
    const seen = logPacket(packet);
    await wait(hop - reach);
    const opened = await rns.openMessage(to.id, from.id, packet);
    if (!opened || e !== epoch) return;
    addBubble(to, 'in', opened.text, file);
    if (opened.signedOk) {
      setState(row, 'Delivered');
      setTimeout(() => {
        if (e === epoch && row.isConnected) setState(row, 'Read');
      }, stillness.matches ? 120 : 420);
    } else {
      setState(row, 'Not verified');
    }
    announce(`${to === people.you ? 'You' : to.name} received: ${opened.text} ${seen}`);
    if (from === people.you) react();
  }

  const talk = (from, to, text) => enqueue((e) => sendDemoMessage(from, to, text, e));

  function paintIdentity(key) {
    const { address } = people[key].id;
    const fullHex = rns.hex(address);
    $$(`[data-avatar="${key}"]`).forEach((el) => {
      if (typeof globalThis.lxmface === 'function') el.innerHTML = globalThis.lxmface(fullHex, 40);
    });
    $$(`[data-addr="${key}"]`).forEach((el) => {
      el.textContent = shortAddr(address);
      el.title = fullHex;
    });
    if (key === 'you') {
      const idFace = $('#hmIdFace');
      const idAddr = $('#hmIdAddr');
      const heroAddr = $('[data-hero-addr]');
      if (idFace && typeof globalThis.lxmface === 'function') idFace.innerHTML = globalThis.lxmface(fullHex, 48);
      if (idAddr) idAddr.textContent = fullHex;
      if (heroAddr) {
        heroAddr.textContent = shortAddr(address);
        heroAddr.title = fullHex;
      }
    }
  }

  async function initPerson(key, name) {
    const chat = $(`#chat-${key}`);
    people[key] = {
      id: await rns.createIdentity(),
      name,
      log: $('.hm-chat-log', chat),
      input: $('input', chat),
      note: $('.hm-composer-note', chat)
    };
    paintIdentity(key);
  }

  const waitingRow = envLog.firstElementChild?.cloneNode(true);
  function restartDemo() {
    epoch += 1;
    yours = 0;
    for (const p of [people.you, people.alice]) {
      if (!p) continue;
      p.log.replaceChildren();
      p.note.hidden = true;
    }
    dropOffer(true);
    peek.hide();
    if (waitingRow) envLog.replaceChildren(waitingRow.cloneNode(true));
    $$('.hm-relay-line .hm-packet').forEach((p) => p.remove());
    announce('');
  }

  if (await rns.supported()) {
    await initPerson('you', 'You');
    await initPerson('alice', 'Alice');
    const { you, alice } = people;
    you.log.addEventListener('scroll', () => {
      youStick = you.log.scrollHeight - you.log.clientHeight - you.log.scrollTop < 24;
    }, { passive: true });
    let lastYouH = you.log.clientHeight;
    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(() => {
        const h = you.log.clientHeight;
        if (h !== lastYouH) {
          lastYouH = h;
          if (youStick) you.log.scrollTop = you.log.scrollHeight;
        }
      }).observe(you.log);
    }

    const refreshBtn = $('#hmIdRefresh');
    const idStatus = $('#hmIdStatus');
    let busy = false;
    refreshBtn?.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      if (!stillness.matches) {
        $('.ic', refreshBtn)?.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(1turn)' }], {
          duration: 460,
          easing: 'cubic-bezier(.3, 0, .2, 1)'
        });
      }
      try {
        const fresh = await rns.createIdentity();
        const hadChat = you.log.childElementCount + alice.log.childElementCount > 0;
        restartDemo();
        you.id = fresh;
        paintIdentity('you');
        greetWhenVisible();
        if (idStatus) idStatus.textContent = hadChat ? 'New address generated. Live demo reset.' : 'New address generated.';
      } finally {
        busy = false;
      }
    });

    for (const [me, them] of [[you, alice], [alice, you]]) {
      const btn = $('button', me.input.form);
      const syncBtn = () => btn.setAttribute('aria-disabled', String(!me.input.value.trim()));
      btn.disabled = false;
      syncBtn();
      me.input.addEventListener('input', () => {
        syncBtn();
        me.note.hidden = true;
        if (me === you && me.input.value && $('#chat-you .hm-reply-row.is-open .hm-reply-chip:not(.is-get)')) dropOffer();
      });
      me.input.form.addEventListener('submit', (event) => {
        event.preventDefault();
        const text = me.input.value.trim();
        if (!text) return;
        if (rns.contentSize(text) > rns.MAX_CONTENT) {
          me.note.textContent = 'Too long for this demo. The app sends longer messages over an encrypted link.';
          me.note.hidden = false;
          return;
        }
        me.input.value = '';
        syncBtn();
        if (me === you && !$('#chat-you .hm-reply-row.is-open .is-get')) dropOffer();
        talk(me, them, text);
      });
    }

    let watch;
    const playOpener = () => {
      talk(alice, you, 'Hey! Are you on Ratspeak now?');
      enqueue(async () => { if (!yours) offer(replyChip('Yep, just installed it.')); });
    };
    function greetWhenVisible() {
      watch?.disconnect();
      if (!('IntersectionObserver' in window)) return playOpener();
      watch = new IntersectionObserver((entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        watch.disconnect();
        playOpener();
      }, { threshold: 0.3 });
      watch.observe(demoRoot);
    }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver((entries) => {
        demoRoot.classList.toggle('is-offscreen', !entries.some((e) => e.isIntersecting));
      }, { rootMargin: '120px 0px' }).observe(demoRoot);
    }

    greetWhenVisible();
  } else {
    demoRoot.hidden = true;
    const unsup = $('#demo-unsupported');
    if (unsup) unsup.hidden = false;
  }
}
