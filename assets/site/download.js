/* Ratspeak Download — 2026 Editorial Single-Stage Logic */

import { handheldRelease } from '/assets/js/handheld-release.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');

/* ── 0. Theme-Color Meta Sync (overrides legacy theme.js cobalt) ── */
function syncThemeColor() {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) return;
  const dark = document.documentElement.getAttribute('data-theme') !== 'light';
  const expected = dark ? '#111b2e' : '#fbfcff';
  if (meta.getAttribute('content') !== expected) meta.setAttribute('content', expected);
}
syncThemeColor();
document.addEventListener('DOMContentLoaded', syncThemeColor);
setTimeout(syncThemeColor, 0);
if ('MutationObserver' in window) {
  new MutationObserver(syncThemeColor).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme']
  });
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    new MutationObserver(syncThemeColor).observe(themeMeta, {
      attributes: true,
      attributeFilter: ['content']
    });
  }
}

/* ── 1. App Catalog & Live GitHub Releases ──────────────── */
const APPS = {
  core: {
    name: 'Ratspeak Core',
    role: 'Network',
    prefix: 'ratspeakcore-',
    api: 'https://api.github.com/repos/ratspeak/ratspeak-core/releases/latest',
    releases: 'https://github.com/ratspeak/ratspeak-core/releases/latest',
    play: 'https://play.google.com/store/apps/details?id=org.ratspeak.core',
    testflight: 'https://testflight.apple.com/join/ArVPdJCY'
  },
  ratspeak: {
    name: 'Ratspeak Messenger',
    role: 'Chat',
    prefix: 'ratspeak-',
    api: 'https://api.github.com/repos/ratspeak/Ratspeak/releases/latest',
    releases: 'https://github.com/ratspeak/Ratspeak/releases/latest',
    play: 'https://play.google.com/store/apps/details?id=org.ratspeak.android',
    testflight: 'https://testflight.apple.com/join/AzzW4Jg6'
  }
};

const ASSET_SUFFIX = {
  'macos-arm64': '-macos-arm64.dmg',
  'macos-x64': '-macos-x64.dmg',
  'windows-exe': '-windows-x64-setup.exe',
  'linux-appimage': '-linux-x86_64.appimage',
  'linux-deb': '-linux-amd64.deb',
  'linux-rpm': '-linux-x86_64.rpm',
  'android-arm64': '-android-arm64.apk'
};

const releaseState = { core: null, ratspeak: null };

function detectDevice() {
  const ua = (navigator.userAgent || '').toLowerCase();
  if (/iphone|ipad|ipod/.test(ua) || (/macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/android/.test(ua)) return 'android';
  if (/windows/.test(ua)) return 'windows';
  if (/macintosh|mac os x/.test(ua)) return 'macos';
  if (/linux|cros|x11/.test(ua)) return 'linux';
  return 'macos';
}

// Chromium reports the processor and Firefox names the graphics chip. Safari hides both, so it gets Apple Silicon.
async function macIsIntel() {
  try {
    const { architecture } = (await navigator.userAgentData?.getHighEntropyValues?.(['architecture'])) || {};
    if (architecture) return architecture === 'x86';
    const gl = document.createElement('canvas').getContext('webgl');
    return /intel|amd|radeon|nvidia|geforce/i.test(gl?.getParameter(gl.RENDERER) || '');
  } catch {
    return false;
  }
}

/* ── 2. Unified 4-Tab State ─────────────────────────────── */
const stageGrid = $('#dlStageGrid');
const osDesktopBar = $('#dlOsDesktop');
const osMobileBar = $('#dlOsMobile');
const panelGuide = $('#dlPanelGuide');

let activeTab = 'desktop';
let activeDesktopOs = 'macos';
let macIntel = false;
let activeMobileOs = 'android';

function hrefOf(repo, kind) {
  return releaseState[repo]?.assets?.[kind]?.url || APPS[repo].releases;
}

function renderAppRow(repo) {
  const app = APPS[repo];
  const subEl = $(`[data-card-sub="${repo}"]`);
  const ctaEl = $(`[data-card-cta="${repo}"]`);
  if (!subEl || !ctaEl) return;

  const ver = releaseState[repo]?.version;
  const base = ver ? `${app.role} · ${ver}` : app.role;

  if (activeTab === 'mobile') {
    if (activeMobileOs === 'android') {
      subEl.innerHTML = `<span class="dl-row__sub-seg">${base}</span> · <span class="dl-row__sub-seg"><a href="${hrefOf(repo, 'android-arm64')}" data-release-repo="${repo}" data-release-asset="android-arm64">APK</a></span>`;
      ctaEl.innerHTML =
        `<a class="dl-btn" href="${app.play}" aria-label="Download ${app.name} on Google Play" title="Download on Google Play">` +
        `<svg class="dl-btn__ic" aria-hidden="true" focusable="false"><use href="#dl-ic-play"/></svg>Download</a>`;
    } else {
      subEl.innerHTML = `<span class="dl-row__sub-seg">${base}</span> · <span class="dl-row__sub-seg">TestFlight</span>`;
      ctaEl.innerHTML =
        `<a class="dl-btn" href="${app.testflight}" aria-label="Download ${app.name} for iOS via TestFlight" title="Download via TestFlight">` +
        `<svg class="dl-btn__ic dl-btn__ic--apple" aria-hidden="true" focusable="false"><use href="#dl-ic-apple"/></svg>Download</a>`;
    }
    return;
  }

  let primaryKind = 'macos-arm64';
  let subHtml = `<span class="dl-row__sub-seg">${base}</span>`;

  if (activeDesktopOs === 'macos') {
    const [arch, other, otherKind] = macIntel
      ? ['Intel', 'Apple Silicon', 'macos-arm64']
      : ['Apple Silicon', 'Intel', 'macos-x64'];
    primaryKind = macIntel ? 'macos-x64' : 'macos-arm64';
    subHtml =
      `<span class="dl-row__sub-seg">${base}</span> · <span class="dl-row__sub-seg">${arch}</span><br>` +
      `<a href="${hrefOf(repo, otherKind)}" data-release-repo="${repo}" data-release-asset="${otherKind}">Get ${other} version</a>`;
  } else if (activeDesktopOs === 'windows') {
    primaryKind = 'windows-exe';
  } else {
    primaryKind = 'linux-appimage';
    subHtml =
      `<span class="dl-row__sub-seg">${base}</span> · ` +
      `<span class="dl-row__sub-seg"><a href="${hrefOf(repo, 'linux-deb')}" data-release-repo="${repo}" data-release-asset="linux-deb">.deb</a> · ` +
      `<a href="${hrefOf(repo, 'linux-rpm')}" data-release-repo="${repo}" data-release-asset="linux-rpm">.rpm</a></span>`;
  }

  subEl.innerHTML = subHtml;
  ctaEl.innerHTML = `<a class="dl-btn" href="${hrefOf(repo, primaryKind)}" data-release-repo="${repo}" data-release-asset="${primaryKind}">Download</a>`;
}

function renderAllAppRows() {
  renderAppRow('core');
  renderAppRow('ratspeak');
  if (!panelGuide) return;
  if (activeTab === 'mobile') {
    panelGuide.href = activeMobileOs === 'android'
      ? 'https://docs.ratspeak.org/docs/getting-started/install-and-platform-setup#android'
      : 'https://docs.ratspeak.org/docs/getting-started/install-and-platform-setup#ios';
    panelGuide.textContent = 'Mobile setup guide ↗';
  } else {
    panelGuide.href = 'https://docs.ratspeak.org/docs/getting-started/install-and-platform-setup';
    panelGuide.textContent = 'Setup guide ↗';
  }
}

const initializedCarousels = new WeakSet();

function setTab(tab, { updateHash = true } = {}) {
  if (!['desktop', 'mobile', 'handhelds', 'flasher'].includes(tab)) tab = 'desktop';
  activeTab = tab;

  $$('.dl-tab').forEach((btn) => {
    const on = btn.dataset.tab === activeTab;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
    btn.tabIndex = on ? 0 : -1;
  });

  if (stageGrid) {
    stageGrid.dataset.activeTab = activeTab;
    stageGrid.setAttribute('aria-labelledby', `dl-tab-${activeTab}`);
  }

  $$('[data-view]').forEach((view) => {
    const on = view.dataset.view === activeTab;
    view.hidden = !on;
    view.classList.toggle('is-active', on);
  });

  ensureCarouselForTab(activeTab);

  const paneKey = activeTab === 'desktop' || activeTab === 'mobile' ? 'apps' : activeTab;
  $$('[data-pane]').forEach((pane) => {
    const on = pane.dataset.pane === paneKey;
    pane.hidden = !on;
    pane.classList.toggle('is-active', on);
  });

  if (osDesktopBar) osDesktopBar.hidden = activeTab !== 'desktop';
  if (osMobileBar) osMobileBar.hidden = activeTab !== 'mobile';

  if (paneKey === 'apps') renderAllAppRows();

  if (updateHash) {
    const hashVal = activeTab === 'handhelds' ? activeBoard : activeTab;
    try { history.replaceState(history.state, '', '#' + hashVal); } catch {}
  }
}

function setDesktopOs(os) {
  if (!['macos', 'windows', 'linux'].includes(os)) os = 'macos';
  activeDesktopOs = os;
  $$('#dlOsDesktop .dl-picker__btn').forEach((btn) => {
    const on = btn.dataset.os === activeDesktopOs;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  renderAllAppRows();
}

function setMobileOs(os) {
  if (!['android', 'ios'].includes(os)) os = 'android';
  activeMobileOs = os;
  $$('#dlOsMobile .dl-picker__btn').forEach((btn) => {
    const on = btn.dataset.os === activeMobileOs;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  renderAllAppRows();
}

const tabBar = $('.dl-tabs');
tabBar?.addEventListener('click', (e) => {
  const btn = e.target.closest('.dl-tab');
  if (btn?.dataset.tab) setTab(btn.dataset.tab);
});
tabBar?.addEventListener('keydown', (e) => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
  const tabs = $$('.dl-tab', tabBar);
  const idx = tabs.indexOf(document.activeElement);
  if (idx === -1) return;
  e.preventDefault();
  const next = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (idx + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
  setTab(tabs[next].dataset.tab);
  tabs[next].focus();
});

$$('#dlOsDesktop .dl-picker__btn').forEach((btn) => btn.addEventListener('click', () => setDesktopOs(btn.dataset.os)));
$$('#dlOsMobile .dl-picker__btn').forEach((btn) => btn.addEventListener('click', () => setMobileOs(btn.dataset.os)));

function resolveReleases() {
  if (typeof fetch !== 'function') return;
  const cache = (window.ratspeakReleaseCache = window.ratspeakReleaseCache || {});
  ['core', 'ratspeak'].forEach((repo) => {
    const app = APPS[repo];
    if (!cache[app.api]) {
      cache[app.api] = fetch(app.api, { headers: { Accept: 'application/vnd.github+json' } }).then((res) => {
        if (!res.ok) throw new Error('Release lookup failed');
        return res.json();
      });
    }
    cache[app.api].then((release) => {
      const assets = {};
      (Array.isArray(release.assets) ? release.assets : []).forEach((asset) => {
        const name = String(asset.name || '').toLowerCase();
        if (!name.startsWith(app.prefix) || !asset.browser_download_url) return;
        Object.entries(ASSET_SUFFIX).forEach(([kind, suffix]) => {
          if (name.endsWith(suffix)) assets[kind] = { url: asset.browser_download_url, size: asset.size };
        });
      });
      releaseState[repo] = { version: release.tag_name || null, assets };
      renderAllAppRows();
    }).catch(() => {});
  });
}

/* ── 3. Product Carousels (Desktop & Mobile) ────────────── */
function loadSlide(img, { eager = false } = {}) {
  if (!img) return;
  if (eager && img.loading === 'lazy') img.loading = 'eager';
  if (img.dataset.srcset) { img.srcset = img.dataset.srcset; img.removeAttribute('data-srcset'); }
  if (img.dataset.src) { img.src = img.dataset.src; img.removeAttribute('data-src'); }
}

function ensureCarouselForTab(tab) {
  if (tab !== 'desktop' && tab !== 'mobile') return;
  const root = $(`[data-carousel="${tab}"]`);
  if (!root || initializedCarousels.has(root)) return;
  initializedCarousels.add(root);
  initCarousel(root);
}

function initCarousel(root) {
  const slides = $$('.dl-carousel__slide', root);
  const pills = $$('.dl-carousel__pill', root);
  const viewWrap = root.closest('[data-view]');
  if (slides.length < 2 || slides.length !== pills.length) return;

  const INTERVAL = 6000;
  root.style.setProperty('--dl-dur', `${INTERVAL}ms`);
  let current = 0;
  let timer = 0;
  let startedAt = 0;
  let remaining = INTERVAL;
  let playing = !(reduceMotion && reduceMotion.matches);
  const holds = { focus: false, page: document.hidden, view: false, hidden: !!(viewWrap && viewWrap.hidden) };

  const held = () => holds.focus || holds.page || holds.view || holds.hidden;

  function show(i, { restartBar = true } = {}) {
    i = (i + slides.length) % slides.length;
    if (!holds.hidden) loadSlide(slides[i], { eager: true });
    slides.forEach((s, k) => {
      const on = k === i;
      s.classList.toggle('is-active', on);
      if (on) s.removeAttribute('aria-hidden');
      else s.setAttribute('aria-hidden', 'true');
    });
    pills.forEach((p, k) => {
      const on = k === i;
      if (on && restartBar) {
        p.classList.remove('is-active');
        void p.offsetWidth;
      }
      p.classList.toggle('is-active', on);
      p.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    current = i;
  }

  function resetClock() { clearTimeout(timer); timer = 0; remaining = INTERVAL; }

  function advance() { timer = 0; remaining = INTERVAL; show(current + 1); sync(); }

  function sync() {
    const run = playing && !held();
    root.classList.toggle('is-running', run);
    root.classList.toggle('is-static', !playing);
    if (run && !timer) {
      startedAt = Date.now();
      timer = setTimeout(advance, Math.max(0, remaining));
    } else if (!run && timer) {
      clearTimeout(timer);
      timer = 0;
      remaining -= Date.now() - startedAt;
    }
    if (!holds.hidden) {
      loadSlide(slides[current], { eager: true });
      loadSlide(slides[(current + 1) % slides.length], { eager: true });
    }
  }

  function choose(i) { resetClock(); show(i); sync(); }

  pills.forEach((pill, k) => pill.addEventListener('click', () => choose(k)));

  const stage = $('.dl-carousel__stage', root);
  let startTouch = null;
  stage?.addEventListener('pointerdown', (e) => {
    startTouch = e.pointerType === 'mouse' ? null : { x: e.clientX, y: e.clientY };
  });
  stage?.addEventListener('pointerup', (e) => {
    if (!startTouch) return;
    const dx = e.clientX - startTouch.x;
    const dy = e.clientY - startTouch.y;
    startTouch = null;
    if (Math.abs(dx) >= 44 && Math.abs(dx) > 1.4 * Math.abs(dy)) choose(current + (dx < 0 ? 1 : -1));
  });
  stage?.addEventListener('pointercancel', () => { startTouch = null; });

  root.addEventListener('focusin', (e) => {
    if (e.target.matches?.(':focus-visible')) { holds.focus = true; sync(); }
  });
  root.addEventListener('focusout', (e) => { if (!e.relatedTarget || !root.contains(e.relatedTarget)) { holds.focus = false; sync(); } });
  document.addEventListener('visibilitychange', () => { holds.page = document.hidden; sync(); });

  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => {
      const e = entries[entries.length - 1];
      holds.view = !e.isIntersecting || e.intersectionRatio < 0.45;
      sync();
    }, { threshold: [0, 0.45, 1] }).observe(root);
  }

  if (viewWrap && 'MutationObserver' in window) {
    new MutationObserver(() => {
      if (viewWrap.hidden === holds.hidden) return;
      holds.hidden = viewWrap.hidden;
      if (holds.hidden) { resetClock(); show(0, { restartBar: false }); playing = !(reduceMotion && reduceMotion.matches); }
      else { resetClock(); show(0); }
      sync();
    }).observe(viewWrap, { attributes: true, attributeFilter: ['hidden'] });
  }

  reduceMotion?.addEventListener('change', () => {
    if (reduceMotion.matches) { playing = false; resetClock(); }
    sync();
  });

  sync();
}

/* ── 4. LoRa Handhelds ──────────────────────────────────── */
const HANDHELDS = {
  tdeck: {
    name: 'T-Deck Plus',
    shortName: 'T-Deck',
    maker: 'LilyGO',
    art: '<svg class="dl-hw-svg dl-hw-svg--tall"><use href="#dl-hw-tdeck"/></svg>',
    multiMode: true,
    facts: [
      'Encrypted text &amp; voice messages',
      'LoRa radio &amp; Wi-Fi networking',
      'Dual-boot RNode mode (USB or BLE)',
      'GPS time sync &amp; microSD storage'
    ],
    store: '<a href="https://lilygo.cc/products/t-deck-plus-1">LilyGO store ↗</a>'
  },
  cardputer: {
    name: 'Cardputer Adv',
    shortName: 'Cardputer',
    maker: 'M5Stack',
    art: '<svg class="dl-hw-svg dl-hw-svg--wide"><use href="#dl-hw-cardputer"/></svg>',
    multiMode: true,
    facts: [
      'Encrypted text &amp; voice messages',
      'Wi-Fi &amp; LoRa (requires Cap LoRa-1262)',
      'Dual-boot RNode mode (USB or BLE)',
      'microSD message storage'
    ],
    store: '<a href="https://shop.m5stack.com/products/m5stack-cardputer-adv-version-esp32-s3">Cardputer ↗</a> · <a href="https://shop.m5stack.com/products/cap-lora-1262-for-cardputer-adv-sx1262-atgm336h">Cap LoRa ↗</a>'
  },
  tpager: {
    name: 'T-Pager',
    shortName: 'T-Pager',
    maker: 'LilyGO',
    art: '<svg class="dl-hw-svg dl-hw-svg--pager"><use href="#dl-hw-tpager"/></svg>',
    multiMode: true,
    facts: [
      'Encrypted text &amp; voice messages',
      'SX1262 LoRa radio &amp; Wi-Fi',
      'Dual-boot RNode mode (USB or BLE)',
      'GPS time sync &amp; microSD storage'
    ],
    store: '<a href="https://lilygo.cc/products/t-lora-pager">LilyGO store ↗</a>'
  },
  m9: {
    name: 'ThinkNode M9',
    shortName: 'ThinkNode M9',
    maker: 'Elecrow',
    art: '<svg class="dl-hw-svg dl-hw-svg--tall" viewBox="0 0 82 136" fill="none" stroke-linecap="round" stroke-linejoin="round"><use href="/assets/devices/thinknode-m9.svg#thinknode-m9"/></svg>',
    multiMode: false,
    facts: [
      'Encrypted text messages',
      'LR1110 LoRa radio &amp; Wi-Fi',
      'Standalone mode (RNode coming soon)',
      'GNSS &amp; microSD message storage'
    ],
    store: '<a href="https://www.elecrow.com/thinknode-m9-meshtastic-communication-terminal-with-full-keyboard-2-4inch-lcd.html">Elecrow store ↗</a>'
  }
};

const hwMaker = $('#dlHwMaker');
const hwStageName = $('#dlHwStageName');
const hwNotes = $('#dlHwNotes');
const hwArt = $('#dlHwArt');
const hwFacts = $('#dlHwFacts');
const hwStore = $('#dlHwStore');
const fwGroup = $('#dlFwGroup');
const fwSingle = $('#dlFwSingle');
const fwDescFull = $('#dlFwDescFull');
const fwDescStandalone = $('#dlFwDescStandalone');
const hwFlashBtn = $('#dlHwFlashBtn');
const hwBinBtn = $('#dlHwBinBtn');
const hwBrowserNote = $('#dlHwBrowserNote');

let activeBoard = 'tdeck';
const boardPkg = { tdeck: 'full', cardputer: 'full', tpager: 'full', m9: 'standalone' };
const hasWebSerial = typeof navigator !== 'undefined' && 'serial' in navigator;

if (hwBrowserNote && !hasWebSerial) hwBrowserNote.hidden = false;

function currentPkg(board) {
  return HANDHELDS[board].multiMode ? (boardPkg[board] || 'full') : 'standalone';
}

function updateHandheldLinks(board) {
  const release = handheldRelease(board);
  const spec = HANDHELDS[board];
  const pkg = currentPkg(board);
  if (hwMaker) hwMaker.textContent = `${spec.maker} · Ratspeak Handheld ${release?.tag || ''}`.trim();
  if (hwFlashBtn) {
    hwFlashBtn.dataset.flash = board;
    hwFlashBtn.href = `/flash.html?device=${encodeURIComponent(board)}&package=${encodeURIComponent(pkg)}`;
  }
  if (!release) return;

  const query = `source=handheld&device=${board}&package=${pkg}&version=${encodeURIComponent(release.tag)}`;
  if (hwBinBtn) hwBinBtn.href = `/api/firmware?${query}`;
  if (hwNotes) hwNotes.href = `https://github.com/${release.repo}/releases/tag/${encodeURIComponent(release.tag)}`;
}

function setBoard(board, { updateHash = true } = {}) {
  if (!HANDHELDS[board]) board = 'tdeck';
  activeBoard = board;
  const spec = HANDHELDS[board];

  $$('#dlHwBar .dl-picker__btn').forEach((btn) => {
    const on = btn.dataset.board === board;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  });

  if (hwStageName) hwStageName.textContent = spec.name;
  if (hwArt) hwArt.innerHTML = spec.art;
  if (hwFacts) hwFacts.innerHTML = spec.facts.map((line) => `<li>${line}</li>`).join('');
  if (hwStore) hwStore.innerHTML = spec.store;

  if (fwGroup) fwGroup.hidden = !spec.multiMode;
  if (fwSingle) fwSingle.hidden = spec.multiMode;
  if (spec.multiMode) {
    if (fwDescFull) fwDescFull.textContent = `Pick the mode each time the ${spec.shortName} starts.`;
    if (fwDescStandalone) fwDescStandalone.textContent = `Send and read messages on the ${spec.shortName} itself.`;
    const pkg = currentPkg(board);
    $$('input[name="dl-hw-pkg"]').forEach((r) => { r.checked = r.value === pkg; });
  }

  updateHandheldLinks(board);

  if (updateHash && activeTab === 'handhelds') {
    try { history.replaceState(history.state, '', '#' + board); } catch {}
  }
}

$$('#dlHwBar .dl-picker__btn').forEach((btn) => btn.addEventListener('click', () => setBoard(btn.dataset.board)));

$$('input[name="dl-hw-pkg"]').forEach((radio) => {
  radio.addEventListener('change', () => {
    if (!radio.checked) return;
    boardPkg[activeBoard] = radio.value;
    updateHandheldLinks(activeBoard);
  });
});

/* ── 5. Boot: Auto-Detect & Hash Routing ────────────────── */
const detected = detectDevice();
if (detected === 'windows' || detected === 'linux') activeDesktopOs = detected;
if (detected === 'ios' || detected === 'android') activeMobileOs = detected;

setDesktopOs(activeDesktopOs);
setMobileOs(activeMobileOs);
setBoard('tdeck', { updateHash: false });

if (detected === 'macos') {
  macIsIntel().then((intel) => {
    if (!intel) return;
    macIntel = true;
    renderAllAppRows();
  });
}

function applyHash(hash) {
  const clean = (hash || '').replace('#', '').toLowerCase();
  if (clean === 'desktop' || clean === 'mobile' || clean === 'flasher') {
    setTab(clean, { updateHash: false });
    return 'tab';
  }
  if (clean === 'macos' || clean === 'windows' || clean === 'linux') {
    setDesktopOs(clean);
    setTab('desktop', { updateHash: false });
    return 'tab';
  }
  if (clean === 'android' || clean === 'grapheneos') {
    setMobileOs('android');
    setTab('mobile', { updateHash: false });
    return 'tab';
  }
  if (clean === 'ios' || clean === 'iphone') {
    setMobileOs('ios');
    setTab('mobile', { updateHash: false });
    return 'tab';
  }
  if (clean === 'boards') { setTab('flasher', { updateHash: false }); return 'tab'; }
  if (clean === 'handhelds') { setTab('handhelds', { updateHash: false }); return 'tab'; }
  if (clean === 'more' || clean === 'tui') {
    setTab('desktop', { updateHash: false });
    requestAnimationFrame(() => $('#more')?.scrollIntoView({
      behavior: reduceMotion?.matches ? 'auto' : 'smooth',
      block: 'center'
    }));
    return 'anchor';
  }
  if (HANDHELDS[clean]) {
    setBoard(clean, { updateHash: false });
    setTab('handhelds', { updateHash: false });
    return 'tab';
  }
  return null;
}

const initialHash = applyHash(location.hash);
if (!initialHash) {
  setTab(detected === 'ios' || detected === 'android' ? 'mobile' : 'desktop', { updateHash: false });
} else if (initialHash === 'tab') {
  requestAnimationFrame(() => window.scrollTo(0, 0));
}

window.addEventListener('hashchange', () => applyHash(location.hash));

resolveReleases();
