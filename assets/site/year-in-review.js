// Interactive controller for /2026.html — Ratspeak 2026 Year in Review.
// Zero network requests, zero storage writes, zero input retention.

import {
  CARD_DATA,
  SCAN_SKIP_LOCK_MS,
  SCAN_STEPS,
  SHAME_BEAT,
  SLIDES,
  actForPhase,
  buildXShareUrl,
  createInitialState,
  generateSampleHex,
  hasNonEmptyInput,
  moodForState,
  reduceState,
} from './year-in-review-core.js';
import { ensureCardFonts, renderCardBlob } from './year-in-review-card.js';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const $ = (id) => document.getElementById(id);

const els = {
  body: document.body,
  card: $('yir-card'),
  rat: $('yir-rat'),
  live: $('yir-live'),

  // Act 1: Entry
  panelEntry: $('panel-entry'),
  form: $('yir-form'),
  input: $('yir-address'),
  addressInfoBtn: $('yir-address-info-btn'),
  addressInfoPop: $('yir-address-info-pop'),
  error: $('yir-error'),
  sampleBtn: $('yir-sample-btn'),

  // Act 2: Scan
  panelScan: $('panel-scan'),
  scanHeading: $('yir-scan-heading'),
  scanPct: $('yir-scan-pct'),
  scanFill: $('yir-progress-fill'),
  scanList: $('yir-telemetry'),
  scanReady: $('yir-scan-ready'),
  skipBtn: $('yir-skip-btn'),

  // Act 3: Slides
  panelSlide: $('panel-slide'),
  segments: $('yir-segments'),
  slideKicker: $('yir-slide-kicker'),
  slideCount: $('yir-slide-count'),
  slideHeading: $('yir-slide-heading'),
  verdictSr: $('yir-verdict-sr'),
  verdictVisual: $('yir-verdict-visual'),
  slideAccent: $('yir-slide-accent'),
  slideExplanation: $('yir-slide-explanation'),
  slideBack: $('yir-slide-back'),
  slideNext: $('yir-slide-next'),
  slideNextLabel: $('yir-slide-next-label'),

  // Act 4: Shame
  panelShame: $('panel-shame'),
  shameHeading: $('yir-shame-heading'),
  shameBadge: $('yir-shame-badge'),
  shameLabel: $('yir-shame-label'),
  shameNum: $('yir-shame-num'),
  shameBody: $('yir-shame-body'),
  shameProof: $('yir-shame-proof'),
  shameBack: $('yir-shame-back'),
  shameNext: $('yir-shame-next'),

  // Act 5: Finale
  panelFinale: $('panel-finale'),
  finaleHeading: $('yir-finale-heading'),
  cardImg: $('yir-card-img'),
  downloadBtn: $('yir-download-btn'),
  downloadLabel: $('yir-download-label'),
  copyBtn: $('yir-copy-btn'),
  copyLabel: $('yir-copy-label'),
  nativeShareBtn: $('yir-native-share-btn'),
  xShareLink: $('yir-x-share'),
  replayBtn: $('yir-replay-btn'),
};

let state = createInitialState();
let cardBlobPromise = null;
let cardBlobCached = null;
let cardImgObjectUrl = null;
let lastRenderedPhase = null;
let lastRenderedSlide = -1;
const activeTimers = new Set();

function clearTimers() {
  for (const id of activeTimers) clearTimeout(id);
  activeTimers.clear();
}

function schedule(ms, epoch, fn) {
  const id = setTimeout(() => {
    activeTimers.delete(id);
    if (epoch !== state.epoch) return;
    fn();
  }, ms);
  activeTimers.add(id);
  return id;
}

function announce(text) {
  if (!els.live) return;
  els.live.textContent = '';
  requestAnimationFrame(() => {
    els.live.textContent = text;
  });
}

function focusSoft(el) {
  if (!el) return;
  try {
    el.focus({ preventScroll: true });
  } catch {
    el.focus();
  }
}

function warmCardBlob() {
  if (!cardBlobPromise) {
    cardBlobPromise = renderCardBlob().then((blob) => {
      cardBlobCached = blob;
      return blob;
    });
  }
  return cardBlobPromise;
}

function dispatch(action) {
  const prev = state;
  const next = reduceState(prev, { ...action, now: performance.now() });
  if (next === prev) return false;
  clearTimers();
  state = next;
  syncUI(prev, next);
  return true;
}

function setAddressInfoOpen(open) {
  if (!els.addressInfoBtn || !els.addressInfoPop) return;
  els.addressInfoBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  els.addressInfoPop.hidden = !open;
}

function syncUI(prev, next) {
  setAddressInfoOpen(false);
  const act = actForPhase(next.phase);
  els.body.setAttribute('data-act', act);
  els.rat.setAttribute('data-mood', moodForState(next));

  const isFinale = next.phase === 'SUMMARY';
  els.card.hidden = isFinale;
  els.panelFinale.hidden = !isFinale;
  els.panelEntry.hidden = next.phase !== 'ENTRY';
  els.panelScan.hidden = next.phase !== 'SCANNING';
  els.panelSlide.hidden = next.phase !== 'SLIDE';
  els.panelShame.hidden = next.phase !== 'SHAME';

  if (next.phase === 'ENTRY') {
    els.error.textContent = '';
    els.input.removeAttribute('aria-invalid');
    els.rat.style.setProperty('--pupil-x', '0px');
    els.rat.style.setProperty('--pupil-y', '0px');
    if (lastRenderedPhase && lastRenderedPhase !== 'ENTRY') {
      restartEntryAnimation(els.panelEntry);
      focusSoft(els.input);
    }
  } else if (next.phase === 'SCANNING') {
    restartEntryAnimation(els.panelScan);
    runScanTheater(next.epoch);
    ensureCardFonts().catch(() => {});
    focusSoft(els.scanHeading);
  } else if (next.phase === 'SLIDE') {
    renderSlide(next, prev);
    focusSoft(els.slideHeading);
  } else if (next.phase === 'SHAME') {
    renderShame();
    restartEntryAnimation(els.panelShame);
    warmCardBlob().catch(() => {});
    focusSoft(els.shameHeading);
    announce(
      `${SHAME_BEAT.eyebrow}. ${SHAME_BEAT.label}: ${SHAME_BEAT.verdict} ${SHAME_BEAT.proof}`,
    );
  } else if (next.phase === 'SUMMARY') {
    renderFinale();
    restartEntryAnimation(els.panelFinale);
    focusSoft(els.finaleHeading);
    announce('Your 2026 Ratspeak Year in Review card is ready to download or share.');
  }

  if (prev.phase !== next.phase) {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  lastRenderedPhase = next.phase;
  lastRenderedSlide = next.phase === 'SLIDE' ? next.slideIndex : -1;
}

function restartEntryAnimation(panel) {
  if (reducedMotion.matches) return;
  panel.classList.remove('is-entering');
  void panel.offsetWidth;
  panel.classList.add('is-entering');
}

// ── Act 2: High-Tech Fake Loading Theater ────────────────────

function buildTelemetryList() {
  els.scanList.textContent = '';
  for (const step of SCAN_STEPS) {
    const li = document.createElement('li');
    li.className = 'yir-telemetry-row';

    const idx = document.createElement('span');
    idx.className = 'yir-telemetry-idx';
    idx.textContent = step.index;

    const line = document.createElement('span');
    line.textContent = step.line;

    const tag = document.createElement('span');
    tag.className = 'yir-telemetry-tag';
    tag.textContent = `[${step.tag}]`;

    li.append(idx, line, tag);
    els.scanList.append(li);
  }
}

function setScanProgress(pct) {
  els.scanPct.textContent = `${pct}%`;
  els.scanFill.style.transform = `scaleX(${pct / 100})`;
}

function runScanTheater(epoch) {
  buildTelemetryList();
  const rows = [...els.scanList.children];
  els.scanReady.textContent = '';
  els.skipBtn.classList.remove('is-visible');
  setScanProgress(0);
  announce('Analyzing your 2026 Ratspeak activity.');

  if (reducedMotion.matches) {
    rows.forEach((row, idx) => {
      row.classList.add('is-done');
      const doneTag = SCAN_STEPS[idx]?.doneTag;
      if (doneTag) row.lastElementChild.textContent = `[${doneTag}]`;
    });
    setScanProgress(100);
    els.scanReady.textContent = 'READY — 0 records found.';
    els.skipBtn.classList.add('is-visible');
    schedule(550, epoch, () => dispatch({ type: 'SCAN_COMPLETE', epoch }));
    return;
  }

  schedule(SCAN_SKIP_LOCK_MS, epoch, () => {
    els.skipBtn.classList.add('is-visible');
  });

  let elapsed = 40;
  SCAN_STEPS.forEach((step, idx) => {
    schedule(elapsed, epoch, () => {
      if (idx > 0) {
        rows[idx - 1].classList.remove('is-active');
        rows[idx - 1].classList.add('is-done');
        const prevDoneTag = SCAN_STEPS[idx - 1]?.doneTag;
        if (prevDoneTag) rows[idx - 1].lastElementChild.textContent = `[${prevDoneTag}]`;
      }
      rows[idx].classList.add('is-active');
      setScanProgress(step.pct);
    });
    elapsed += step.durationMs;
  });

  // Brief comedic pause at 99% already folded into step 4 duration; snap to 100% + 0 records
  schedule(elapsed, epoch, () => {
    const last = rows[rows.length - 1];
    if (last) {
      last.classList.remove('is-active');
      last.classList.add('is-done');
    }
    setScanProgress(100);
    els.scanReady.textContent = 'READY — 0 records found.';
    announce('0 records found.');
  });

  schedule(elapsed + 360, epoch, () => {
    dispatch({ type: 'SCAN_COMPLETE', epoch });
  });
}

// ── Act 3: Deadpan Reveal Slides ─────────────────────────────

function renderProgressSegments() {
  els.segments.textContent = '';
  SLIDES.forEach((slide, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'yir-seg';
    btn.setAttribute('aria-label', `Slide ${idx + 1} of ${SLIDES.length}: ${slide.label}`);
    if (idx === state.slideIndex) {
      btn.classList.add('is-current');
      btn.setAttribute('aria-current', 'step');
    } else if (idx < state.slideIndex) {
      btn.classList.add('is-past');
    }
    btn.disabled = idx > state.maxSlideSeen || idx === state.slideIndex;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      dispatch({ type: 'JUMP', index: idx });
    });
    els.segments.append(btn);
  });
}

function buildSlideAccent(accentKind, animate, epoch) {
  els.slideAccent.textContent = '';

  if (accentKind === 'cipher') {
    const rule = document.createElement('div');
    rule.className = 'yir-accent-rule';
    els.slideAccent.append(rule);
    return;
  }

  if (accentKind === 'avatar') {
    const wrap = document.createElement('div');
    wrap.className = 'yir-accent-avatar';
    const ring = document.createElement('span');
    ring.className = 'yir-avatar-ring';
    ring.textContent = '?';
    const cap = document.createElement('span');
    cap.className = 'yir-avatar-caption';
    cap.textContent = '0 contacts mapped';
    wrap.append(ring, cap);
    els.slideAccent.append(wrap);
    return;
  }

  if (accentKind === 'bars') {
    // 24-hour distribution peaking around 3 a.m., then collapsing dead-flat to zero
    const fakeHeights = [
      0.42, 0.68, 0.88, 1.0, 0.72, 0.34, 0.16, 0.22,
      0.38, 0.52, 0.44, 0.36, 0.48, 0.41, 0.33, 0.55,
      0.62, 0.49, 0.58, 0.74, 0.82, 0.64, 0.51, 0.46,
    ];
    const bars = document.createElement('div');
    bars.className = 'yir-bars';
    if (!animate) bars.classList.add('is-flat');
    for (const h of fakeHeights) {
      const b = document.createElement('span');
      b.className = 'yir-bar';
      b.style.setProperty('--h', String(h));
      bars.append(b);
    }
    const axis = document.createElement('div');
    axis.className = 'yir-bars-axis';
    for (const label of ['12 AM', '6 AM', '12 PM', '6 PM', '11 PM']) {
      const s = document.createElement('span');
      s.textContent = label;
      axis.append(s);
    }
    els.slideAccent.append(bars, axis);
    if (animate) {
      schedule(260, epoch, () => {
        bars.classList.add('is-flat');
      });
    }
    return;
  }

  if (accentKind === 'coords') {
    const chip = document.createElement('span');
    chip.className = 'yir-coords';
    chip.textContent = '██.████° N · ███.████° W';
    els.slideAccent.append(chip);
    return;
  }

  if (accentKind === 'ledger') {
    const pill = document.createElement('span');
    pill.className = 'yir-ledger-pill';
    pill.textContent = 'ACCOUNT: NONE · AD ID: NONE · PROFILE: 0 B';
    els.slideAccent.append(pill);
  }
}

function runCipherReveal(finalText, epoch) {
  const frames = ['14,892', '08,417', '03,904', '??,???', 'UN?????', 'UNKNO??', finalText];
  els.verdictVisual.textContent = frames[0];
  frames.slice(1).forEach((frame, i) => {
    schedule((i + 1) * 58, epoch, () => {
      els.verdictVisual.textContent = frame;
      if (i === frames.length - 2) {
        els.slideHeading.classList.remove('is-pop');
        void els.slideHeading.offsetWidth;
        els.slideHeading.classList.add('is-pop');
      }
    });
  });
}

function renderSlide(next, prev) {
  const slide = SLIDES[next.slideIndex];
  const isForwardFirst =
    !reducedMotion.matches &&
    next.direction > 0 &&
    (prev.phase !== 'SLIDE' || lastRenderedSlide < next.slideIndex);

  renderProgressSegments();
  els.slideKicker.textContent = slide.label;
  els.slideCount.textContent = `0${next.slideIndex + 1} / 0${SLIDES.length}`;
  els.verdictSr.textContent = slide.verdict;
  els.slideExplanation.textContent = slide.body;
  els.slideNextLabel.textContent = slide.cta;
  els.slideBack.textContent = next.slideIndex === 0 ? '← Start over' : '← Back';

  buildSlideAccent(slide.accent, isForwardFirst, next.epoch);

  els.slideHeading.classList.remove('is-punch', 'is-pop');
  if (slide.accent === 'cipher' && isForwardFirst) {
    runCipherReveal(slide.verdict, next.epoch);
  } else {
    els.verdictVisual.textContent = slide.verdict;
    if (isForwardFirst) {
      void els.slideHeading.offsetWidth;
      els.slideHeading.classList.add('is-punch');
    }
  }

  restartEntryAnimation(els.panelSlide);
  announce(`Slide ${next.slideIndex + 1} of ${SLIDES.length}: ${slide.label} — ${slide.verdict}`);
}

// ── Act 4: Shaming Beat ──────────────────────────────────────

function renderShame() {
  els.shameBadge.textContent = SHAME_BEAT.eyebrow;
  els.shameLabel.textContent = SHAME_BEAT.label;
  els.shameNum.textContent = SHAME_BEAT.verdict;
  els.shameBody.textContent = SHAME_BEAT.body;
  els.shameProof.textContent = SHAME_BEAT.proof;
  els.shameNext.querySelector('.yir-btn__label').textContent = SHAME_BEAT.cta;
  els.shameHeading.classList.remove('is-punch');
  if (!reducedMotion.matches) {
    void els.shameHeading.offsetWidth;
    els.shameHeading.classList.add('is-punch');
  }
}

// ── Act 5: Shareable Card & Export ───────────────────────────

function renderFinale() {
  els.xShareLink.href = buildXShareUrl();
  els.cardImg.alt =
    `Ratspeak 2026 Year in Review card: ${CARD_DATA.stamp} ` +
    CARD_DATA.rows.map((r) => `${r.key}: ${r.value}`).join('. ') +
    `. ${CARD_DATA.totalKey}: ${CARD_DATA.totalValue}.`;

  // Feature-detect Copy Image
  const canCopyImage = Boolean(navigator.clipboard?.write && typeof ClipboardItem !== 'undefined');
  els.copyBtn.hidden = !canCopyImage;

  warmCardBlob()
    .then((blob) => {
      if (cardImgObjectUrl) URL.revokeObjectURL(cardImgObjectUrl);
      cardImgObjectUrl = URL.createObjectURL(blob);
      els.cardImg.src = cardImgObjectUrl;

      // Progressive mobile native share (images to Photos / X app)
      if (typeof navigator.canShare === 'function' && typeof File !== 'undefined') {
        try {
          const probe = new File([blob], 'ratspeak-2026-year-in-review.png', { type: 'image/png' });
          els.nativeShareBtn.hidden = !navigator.canShare({ files: [probe] });
        } catch {
          els.nativeShareBtn.hidden = true;
        }
      }
    })
    .catch(() => {});
}

function flashButtonLabel(labelEl, temporaryText, fallbackText, ms = 2000) {
  labelEl.textContent = temporaryText;
  const epoch = state.epoch;
  schedule(ms, epoch, () => {
    labelEl.textContent = fallbackText;
  });
}

function triggerPngDownload(blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'ratspeak-2026-year-in-review.png';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// ── Event Wiring ─────────────────────────────────────────────

els.addressInfoBtn?.addEventListener('click', (event) => {
  event.stopPropagation();
  const isOpen = els.addressInfoBtn.getAttribute('aria-expanded') === 'true';
  setAddressInfoOpen(!isOpen);
});

els.addressInfoPop?.addEventListener('click', (event) => {
  event.stopPropagation();
});

document.addEventListener('pointerdown', (event) => {
  if (!els.addressInfoBtn || els.addressInfoBtn.getAttribute('aria-expanded') !== 'true') return;
  const target = event.target instanceof Node ? event.target : null;
  if (target && (els.addressInfoBtn.contains(target) || els.addressInfoPop?.contains(target))) return;
  setAddressInfoOpen(false);
});

els.form.addEventListener('submit', (event) => {
  event.preventDefault();
  const nonEmpty = hasNonEmptyInput(els.input.value);
  if (!nonEmpty) {
    els.input.setAttribute('aria-invalid', 'true');
    els.error.textContent = 'Enter an address (or try a random one below).';
    if (!reducedMotion.matches) {
      els.input.classList.remove('is-nudge');
      void els.input.offsetWidth;
      els.input.classList.add('is-nudge');
    }
    focusSoft(els.input);
    return;
  }
  // Wipe the DOM field immediately; never store user input in any JS variable or storage.
  els.input.value = '';
  els.input.removeAttribute('aria-invalid');
  els.error.textContent = '';
  dispatch({ type: 'SUBMIT', nonEmpty: true });
});

let twitchTimer = 0;
els.input.addEventListener('input', () => {
  const len = els.input.value.length;
  if (len > 0 && els.input.getAttribute('aria-invalid') === 'true') {
    els.input.removeAttribute('aria-invalid');
    els.error.textContent = '';
  }
  if (!reducedMotion.matches && state.phase === 'ENTRY') {
    const ratio = Math.min(len, 32) / 32;
    const px = (-2.2 + ratio * 4.4).toFixed(2);
    els.rat.style.setProperty('--pupil-x', `${px}px`);
    els.rat.style.setProperty('--pupil-y', len > 0 ? '1.2px' : '0px');
    clearTimeout(twitchTimer);
    els.rat.classList.add('is-twitch');
    twitchTimer = setTimeout(() => els.rat.classList.remove('is-twitch'), 180);
  }
});

els.sampleBtn.addEventListener('click', () => {
  if (state.phase !== 'ENTRY') return;
  const sample = generateSampleHex();
  els.input.removeAttribute('aria-invalid');
  els.error.textContent = '';
  if (reducedMotion.matches) {
    els.input.value = '';
    dispatch({ type: 'SUBMIT', nonEmpty: true });
    return;
  }
  // Briefly show a freshly generated local sample hex so X visitors see what an LXMF address looks like, then wipe.
  els.input.value = sample;
  const epoch = state.epoch;
  schedule(240, epoch, () => {
    els.input.value = '';
    dispatch({ type: 'SUBMIT', nonEmpty: true });
  });
});

els.skipBtn.addEventListener('click', () => {
  dispatch({ type: 'SKIP_SCAN' });
});

els.slideBack.addEventListener('click', (e) => {
  e.stopPropagation();
  dispatch({ type: 'PREV' });
});

els.slideNext.addEventListener('click', (e) => {
  e.stopPropagation();
  dispatch({ type: 'NEXT' });
});

els.shameBack.addEventListener('click', (e) => {
  e.stopPropagation();
  dispatch({ type: 'PREV' });
});

els.shameNext.addEventListener('click', (e) => {
  e.stopPropagation();
  dispatch({ type: 'NEXT' });
});

// Tap/click anywhere non-interactive on the Slide card body to advance
els.panelSlide.addEventListener('click', (event) => {
  if (state.phase !== 'SLIDE') return;
  if (event.target instanceof Element && event.target.closest('button, a, input')) return;
  if (window.getSelection?.().toString()) return;
  dispatch({ type: 'NEXT' });
});

// Horizontal touch swipe support on story slides & shame beat
let swipeStart = null;
els.card.addEventListener(
  'pointerdown',
  (e) => {
    if (e.pointerType !== 'touch') return;
    if (state.phase !== 'SLIDE' && state.phase !== 'SHAME') return;
    swipeStart = { x: e.clientX, y: e.clientY, t: performance.now() };
  },
  { passive: true },
);

els.card.addEventListener(
  'pointerup',
  (e) => {
    if (!swipeStart || e.pointerType !== 'touch') return;
    const dx = e.clientX - swipeStart.x;
    const dy = e.clientY - swipeStart.y;
    const dt = Math.max(1, performance.now() - swipeStart.t);
    swipeStart = null;
    if (Math.abs(dy) > Math.abs(dx)) return;
    const velocity = Math.abs(dx) / dt;
    if (Math.abs(dx) >= 48 || (Math.abs(dx) >= 24 && velocity >= 0.35)) {
      dispatch({ type: dx < 0 ? 'NEXT' : 'PREV' });
    }
  },
  { passive: true },
);

// Keyboard navigation
document.addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.key === 'Escape' && els.addressInfoBtn?.getAttribute('aria-expanded') === 'true') {
    event.preventDefault();
    setAddressInfoOpen(false);
    focusSoft(els.addressInfoBtn);
    return;
  }
  const target = event.target instanceof Element ? event.target : null;
  const inInput = Boolean(target?.closest('input, textarea, select'));
  const onControl = Boolean(target?.closest('button, a'));

  if (state.phase === 'SCANNING') {
    if (event.key === 'Escape') {
      event.preventDefault();
      dispatch({ type: 'CANCEL_SCAN' });
    } else if (
      event.key === 'ArrowRight' ||
      (!onControl && (event.key === 'Enter' || event.key === ' '))
    ) {
      event.preventDefault();
      dispatch({ type: 'SKIP_SCAN' });
    }
    return;
  }

  if (inInput) return;

  if (state.phase === 'SLIDE' || state.phase === 'SHAME') {
    if (event.key === 'ArrowRight' || event.key === 'PageDown') {
      event.preventDefault();
      dispatch({ type: 'NEXT' });
    } else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
      event.preventDefault();
      dispatch({ type: 'PREV' });
    } else if (!onControl && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      dispatch({ type: 'NEXT' });
    }
    return;
  }

  if (state.phase === 'SUMMARY' && event.key === 'ArrowLeft') {
    event.preventDefault();
    dispatch({ type: 'PREV' });
  }
});

// Act 5 Export Controls
els.downloadBtn.addEventListener('click', async () => {
  try {
    const blob = cardBlobCached || (await warmCardBlob());
    triggerPngDownload(blob);
    flashButtonLabel(els.downloadLabel, 'Saved PNG ✓', 'Download PNG');
    announce('Card downloaded.');
  } catch {
    flashButtonLabel(els.downloadLabel, 'Could not export', 'Download PNG');
  }
});

els.copyBtn.addEventListener('click', async () => {
  // Pass Promise<Blob> synchronously inside user gesture so Safari keeps clipboard activation!
  const blobPromise = cardBlobCached ? Promise.resolve(cardBlobCached) : warmCardBlob();
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blobPromise })]);
    flashButtonLabel(els.copyLabel, 'Copied — paste on X ✓', 'Copy image', 2400);
    announce('Card image copied to clipboard.');
  } catch {
    try {
      const blob = await blobPromise;
      triggerPngDownload(blob);
      flashButtonLabel(els.copyLabel, 'Saved PNG instead ✓', 'Copy image', 2400);
      announce('Clipboard unavailable; downloaded PNG instead.');
    } catch {
      flashButtonLabel(els.copyLabel, 'Use Download PNG', 'Copy image', 2200);
    }
  }
});

els.nativeShareBtn.addEventListener('click', async () => {
  try {
    const blob = cardBlobCached || (await warmCardBlob());
    const file = new File([blob], 'ratspeak-2026-year-in-review.png', { type: 'image/png' });
    await navigator.share({
      title: 'Ratspeak 2026 Year in Review',
      text: 'My 2026 @ratspeakorg Year in Review is in. Messages sent: Unknown. Data collected: 0 bytes.',
      url: CARD_DATA.canonicalUrl,
      files: [file],
    });
  } catch {
    // User cancelled native share sheet; do nothing.
  }
});

els.replayBtn.addEventListener('click', () => {
  dispatch({ type: 'REPLAY' });
});

window.addEventListener('pagehide', () => {
  if (cardImgObjectUrl) {
    URL.revokeObjectURL(cardImgObjectUrl);
    cardImgObjectUrl = null;
  }
});

// Initial paint
syncUI(state, state);
