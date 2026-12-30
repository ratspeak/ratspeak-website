/* Ratspeak Web Flasher — Production Utility Controller
   Layers cleanly atop production /assets/site/flasher.js with zero fluff:
   - Unified Handhelds, RNode, rsNode Beta, and Custom tabs
   - Live RNode board search synced directly to #rnodeVariantSelect
   - Clean single-column rsNode lock gate (no filler marketing column)
   - Browse & direct firmware downloads preserved when WebSerial is unavailable */

import {
  HANDHELD_RELEASE_TAG,
  handheldRelease,
  handheldPackage,
  verifyHandheldDownload,
  validateHandheldImage
} from '/assets/js/handheld-release.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const hasWebSerial = typeof navigator !== 'undefined' && 'serial' in navigator;

/* ── Theme-Color Meta Sync (overrides legacy theme.js cobalt) ── */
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

const HANDHELD_ALIASES = {
  tdeck: 'tdeck', rsdeck: 'tdeck', ratdeck: 'tdeck',
  cardputer: 'cardputer', rscardputer: 'cardputer', ratcom: 'cardputer',
  tpager: 'tpager', rspager: 'tpager', pager: 'tpager',
  m9: 'm9', thinknode_m9: 'm9'
};

const HANDHELDS = {
  tdeck: {
    name: 'T-Deck Plus',
    shortName: 'T-Deck',
    spec: 'LilyGO · ESP32-S3 · 16\u00A0MB flash',
    chipMeta: 'ESP32-S3 · 16\u00A0MB',
    multiMode: true,
    legacy: { label: 'ratspeak/rsDeck releases ↗', href: 'https://github.com/ratspeak/rsDeck/releases' },
    prep: 'Bootloader: power off, hold trackball down, switch on.'
  },
  cardputer: {
    name: 'Cardputer Adv',
    shortName: 'Cardputer',
    spec: 'M5Stack · ESP32-S3 · 8\u00A0MB flash',
    chipMeta: 'ESP32-S3 · 8\u00A0MB',
    multiMode: true,
    legacy: { label: 'ratspeak/rsCardputer releases ↗', href: 'https://github.com/ratspeak/rsCardputer/releases' },
    prep: 'Bootloader: power off, hold G0 while plugging in USB.'
  },
  tpager: {
    name: 'T-Pager',
    shortName: 'T-Pager',
    spec: 'LilyGO · ESP32-S3 · 16\u00A0MB flash',
    chipMeta: 'ESP32-S3 · 16\u00A0MB',
    multiMode: true,
    legacy: { label: 'ratspeak/rsPager releases ↗', href: 'https://github.com/ratspeak/rsPager/releases' },
    prep: 'Bootloader: hold BOOT, tap RST, release BOOT.'
  },
  m9: {
    name: 'ThinkNode M9',
    shortName: 'ThinkNode M9',
    spec: 'Elecrow · ESP32-S3 · 16\u00A0MB flash',
    chipMeta: 'ESP32-S3 · 16\u00A0MB',
    multiMode: false,
    legacy: null,
    prep: 'Port missing? <a href="https://www.wch-ic.com/downloads/CH343SER_EXE.html" target="_blank" rel="noopener">WCH CH9102 driver ↗</a>'
  }
};

const PKG_LABELS = {
  full: 'Messenger & radio',
  standalone: 'Messenger only',
  rnode: 'Radio for phone or computer'
};

const els = {
  crumb: $('#flCrumb'),
  deviceInfo: $('#deviceInfo'),
  tabHandhelds: $('#sourceTabHandhelds'),
  tabRnode: $('#sourceTabRnode'),
  tabRsnode: $('#sourceTabRsnode'),
  tabUpload: $('#sourceTabUpload'),
  grid: $('#flWorkbenchGrid'),
  hwPane: $('#handheldFlashPane'),
  fwCustom: $('#firmwareCustom'),
  flashRepair: $('#flashRepair'),
  rsnodeViews: $('#rsnodeViews'),
  rsnodeSteps: $('#rsnodeSteps'),
  rsnodeReady: $('#rsnodeReady'),
  rsnodeBoardPicker: $('#rsnodeBoardPicker'),
  rsnodeBoardSelect: $('#rsnodeBoardSelect'),
  rsnodeUf2: $('#rsnodeUf2'),
  // Handhelds
  hwVerTag: $('#flHwVerTag'),
  hwSpec: $('#flHwSpec'),
  hwModes: $('#flHwModes'),
  hwSingle: $('#flHwSingle'),
  hwDescFull: $('#flHwDescFull'),
  hwDescStandalone: $('#flHwDescStandalone'),
  hwEraseToggle: $('#flHwEraseToggle'),
  hwLegacy: $('#flHwLegacy'),
  hwLegacyLink: $('#flHwLegacyLink'),
  hwAction: $('#flHwAction'),
  hwFlashBtn: $('#flHwFlashBtn'),
  hwNote: $('#flHwNote'),
  // RNode
  rnodeReleaseSelect: $('#rnodeReleaseSelect'),
  rnodeReleaseSub: $('#rnodeReleaseSub'),
  rnodeVariantSelect: $('#rnodeVariantSelect'),
  rnodeBandSelect: $('#rnodeBandSelect'),
  rnodeStatus: $('#rnodeStatus'),
  rnodeSearch: $('#flRnodeSearch'),
  rnodeSearchClear: $('#flRnodeSearchClear'),
  rnodeFilters: $('#flRnodeFilters'),
  rnodeList: $('#flRnodeList'),
  bandRow: $('#flBandRow'),
  bandPills: $('#flBandPills'),
  bandStatic: $('#flBandStatic'),
  provisionExpand: $('#provisionExpand'),
  provisionBoardValue: $('#provisionBoardValue'),
  customProvSlot: $('#flCustomProvSlot'),
  repairEepromSlot: $('#flRepairEepromSlot'),
  // Upload
  fileInput: $('#fileInput'),
  fileName: $('#fileName'),
  fileSize: $('#fileSize'),
  customOffset: $('#customOffset'),
  eraseToggle: $('#eraseToggle'),
  // Right Engine Rail
  bench: $('#flBench'),
  benchHead: $('#flBenchHead'),
  benchTitle: $('#flBenchTitle'),
  benchMeta: $('#flBenchMeta'),
  benchPrepText: $('#flBenchPrepText'),
  nativeAction: $('#flNativeAction'),
  flashBtn: $('#flashBtn'),
  flashBtnNote: $('#flashBtnNote'),
  statusDot: $('#statusDot'),
  statusText: $('#statusText'),
  flashProgress: $('#flashProgress'),
  progressLog: $('#progressLog'),
  flashResult: $('#flashResult'),
  benchDownload: $('#flBenchDownload'),
  benchSep1: $('#flBenchSep1'),
  benchNotes: $('#flBenchNotes'),
  benchSep2: $('#flBenchSep2'),
  benchGuide: $('#flBenchGuide')
};

let activeTopTab = 'rnode';
let activeBoard = 'tdeck';
const DEFAULT_PKG = { tdeck: 'full', cardputer: 'full', tpager: 'full', m9: 'standalone' };
const boardPkg = { ...DEFAULT_PKG };
// Boards whose package the visitor chose; a preselected default gives way to the installed one on update.
const pkgChosen = new Set();
let rnodeQuery = '';
let rnodeMaker = 'all';
let rnodeBrowseFetching = false;
let pendingRnodeInstall = false;
let rnodeMetaByAsset = new Map();
let handheldFlashing = false;
let handheldError = '';
let handheldInjectedUpload = false;
let injectingHandheldUpload = false;
let savedCustomErase = false;
const handheldInfoCache = new Map();
let fromHandheldsCrumb = false;

function isRealRnodeOption(o) {
  return Boolean(o && o.value && /\.zip$/i.test(o.value));
}

function selectedRnodeAsset() {
  const opt = els.rnodeVariantSelect?.selectedOptions?.[0];
  return isRealRnodeOption(opt) ? opt.value : '';
}

function currentPkg(board) {
  return HANDHELDS[board].multiMode ? (boardPkg[board] || 'full') : 'standalone';
}

function classifyRnodeVariant(name, label) {
  const s = `${name} ${label}`.toLowerCase();
  const isNrf = /rak4631|t114|techo/.test(s);
  const chip = isNrf ? 'nRF52 · DFU' : (/s3|v3|v4|supreme|tdeck|xiao/.test(s) ? 'ESP32-S3' : 'ESP32');
  let group = 'Other';
  if (isNrf) group = 'nRF52';
  else if (/heltec/.test(s)) group = 'Heltec';
  else if (/lilygo|tbeam|t3s3|tdeck|lora32|ng20|ng21/.test(s)) group = 'LilyGO';
  return { chip, isNrf, group };
}

function formatShortBand(raw) {
  return String(raw || '')
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s*boards$/i, '')
    .replace(/(\d)-(\d)/g, '$1–$2')
    .trim();
}

/* ── RNode Grouped Radio Directory ──────────────────────── */
function renderRnodeList() {
  if (!els.rnodeVariantSelect || !els.rnodeList) return;
  const opts = [...els.rnodeVariantSelect.options].filter(isRealRnodeOption);
  if (!opts.length) {
    const msg = els.rnodeVariantSelect.options[0]?.textContent || 'Loading boards…';
    els.rnodeList.innerHTML = `<p class="fl-board-empty">${escapeHtml(msg)}</p>`;
    return;
  }

  const q = rnodeQuery.trim().toLowerCase();
  const selectedVal = selectedRnodeAsset();
  const items = opts.map((o) => {
    const meta = rnodeMetaByAsset.get(o.value);
    const info = classifyRnodeVariant(o.value, o.textContent);
    const chip = meta?.flashStrategy === 'nrf52-dfu' ? 'nRF52 · DFU' : info.chip;
    const isNrf = meta?.flashStrategy === 'nrf52-dfu' || info.isNrf;
    const group = isNrf ? 'nRF52' : info.group;
    return { value: o.value, label: o.textContent, chip, isNrf, group };
  }).filter((item) => {
    const lc = `${item.label} ${item.value} ${item.chip}`.toLowerCase();
    if (rnodeMaker === 'Heltec' && item.group !== 'Heltec' && !lc.includes('heltec')) return false;
    if (rnodeMaker === 'LilyGO' && item.group !== 'LilyGO' && !lc.includes('lilygo')) return false;
    if (rnodeMaker === 'nRF52' && !item.isNrf) return false;
    if (rnodeMaker === 'Other' && item.group !== 'Other') return false;
    if (q && !lc.includes(q)) return false;
    return true;
  });

  if (!items.length) {
    els.rnodeList.innerHTML = '<p class="fl-board-empty">No matching boards.</p>';
    return;
  }

  const rowHtml = (item) => {
    const active = item.value === selectedVal;
    return `
      <button type="button" class="fl-dir__row${active ? ' is-active' : ''}" role="radio" aria-checked="${active}" data-rnode-asset="${escapeHtml(item.value)}">
        <span class="fl-radio-dot" aria-hidden="true"></span>
        <span>${escapeHtml(item.label)}</span>
        <span class="fl-dir__chip">${escapeHtml(item.chip)}</span>
      </button>
    `;
  };

  let html = '';
  if (rnodeMaker === 'all') {
    const groupOrder = ['Heltec', 'LilyGO', 'nRF52', 'Other'];
    const populated = groupOrder.map((g) => ({ g, rows: items.filter((i) => i.group === g) })).filter((x) => x.rows.length);
    const showHeaders = populated.length > 1 || !q;
    for (const { g, rows } of populated) {
      if (showHeaders) html += `<div class="fl-dir__group">${escapeHtml(g)}</div>`;
      html += rows.map(rowHtml).join('');
    }
  } else {
    html = items.map(rowHtml).join('');
  }

  els.rnodeList.innerHTML = html;

  els.rnodeList.querySelectorAll('[data-rnode-asset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = btn.dataset.rnodeAsset;
      if (!val || !els.rnodeVariantSelect) return;
      els.rnodeVariantSelect.value = val;
      els.rnodeVariantSelect.dispatchEvent(new Event('change', { bubbles: true }));
      renderRnodeList();
      syncBandPills();
      syncWorkbench();
      if (window.matchMedia('(max-width: 960px)').matches) {
        els.bench?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });
  });
}

let bandPillsOptionsSig = '';
let bandPillsSelectedVal = null;

function syncBandPills() {
  if (!els.rnodeBandSelect || !els.bandRow || !els.bandPills) return;
  const onRnode = activeTopTab === 'rnode';
  const asset = selectedRnodeAsset();
  const opts = [...els.rnodeBandSelect.options].filter((o) => o.value);
  if (!onRnode || !asset || !opts.length) {
    if (!els.bandRow.hidden) els.bandRow.hidden = true;
    return;
  }
  if (els.bandRow.hidden) els.bandRow.hidden = false;
  if (opts.length === 1) {
    if (!els.bandPills.hidden) els.bandPills.hidden = true;
    if (els.bandStatic) {
      const shortLabel = formatShortBand(opts[0].textContent) || opts[0].textContent;
      if (els.bandStatic.textContent !== shortLabel) els.bandStatic.textContent = shortLabel;
      if (els.bandStatic.title !== opts[0].textContent) els.bandStatic.title = opts[0].textContent;
      if (els.bandStatic.hidden) els.bandStatic.hidden = false;
    }
    return;
  }
  if (els.bandStatic && !els.bandStatic.hidden) els.bandStatic.hidden = true;
  if (els.bandPills.hidden) els.bandPills.hidden = false;

  const cur = els.rnodeBandSelect.value;
  const optionsSig = `${asset}\u0002${opts.map((o) => `${o.value}\u0000${o.textContent}`).join('\u0001')}`;
  if (optionsSig !== bandPillsOptionsSig || els.bandPills.childElementCount !== opts.length) {
    bandPillsOptionsSig = optionsSig;
    bandPillsSelectedVal = cur;
    els.bandPills.innerHTML = opts.map((o) => {
      const active = o.value === cur;
      const label = formatShortBand(o.textContent) || o.textContent;
      return `<button type="button" class="${active ? 'is-active' : ''}" role="radio" aria-checked="${active}" data-band-val="${escapeHtml(o.value)}" title="${escapeHtml(o.textContent)}">${escapeHtml(label)}</button>`;
    }).join('');
    return;
  }

  if (cur !== bandPillsSelectedVal) {
    bandPillsSelectedVal = cur;
    els.bandPills.querySelectorAll('[data-band-val]').forEach((btn) => {
      const active = btn.dataset.bandVal === cur;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-checked', String(active));
    });
  }
}

els.bandPills?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-band-val]');
  if (!btn || !els.rnodeBandSelect) return;
  els.rnodeBandSelect.value = btn.dataset.bandVal;
  els.rnodeBandSelect.dispatchEvent(new Event('change', { bubbles: true }));
  syncBandPills();
  syncWorkbench();
});

function syncRnodeStatusVisibility() {
  if (!els.rnodeStatus) return;
  const txt = (els.rnodeStatus.textContent || '').trim();
  els.rnodeStatus.classList.toggle('is-idle', !txt || txt === 'No board selected.');
}

els.rnodeSearch?.addEventListener('input', () => {
  rnodeQuery = els.rnodeSearch.value;
  if (els.rnodeSearchClear) els.rnodeSearchClear.hidden = !rnodeQuery;
  renderRnodeList();
});
els.rnodeSearchClear?.addEventListener('click', () => {
  rnodeQuery = '';
  if (els.rnodeSearch) els.rnodeSearch.value = '';
  els.rnodeSearchClear.hidden = true;
  renderRnodeList();
  els.rnodeSearch?.focus();
});
els.rnodeFilters?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-maker]');
  if (!btn) return;
  rnodeMaker = btn.dataset.maker || 'all';
  els.rnodeFilters.querySelectorAll('[data-maker]').forEach((b) => {
    const on = b === btn;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-selected', String(on));
  });
  renderRnodeList();
});

async function ensureRnodeCatalogLoadedForBrowse(requestedVersion) {
  if (hasWebSerial || !els.rnodeVariantSelect || rnodeBrowseFetching) return;
  const existing = [...els.rnodeVariantSelect.options].filter(isRealRnodeOption);
  if (!requestedVersion && existing.length) return;
  rnodeBrowseFetching = true;
  try {
    const verParam = requestedVersion ? `&version=${encodeURIComponent(requestedVersion)}` : '';
    const [varResp, relResp] = await Promise.all([
      fetch(`/api/firmware?source=rnode&variants=true${verParam}`),
      els.rnodeReleaseSelect && ![...els.rnodeReleaseSelect.options].some((o) => o.value)
        ? fetch('/api/firmware?source=rnode&releases=true').catch(() => null)
        : Promise.resolve(null)
    ]);
    if (!varResp.ok) throw new Error(`HTTP ${varResp.status}`);
    const info = await varResp.json();
    if (!Array.isArray(info.variants) || !info.variants.length) throw new Error('No boards returned');

    if (els.rnodeReleaseSelect) {
      let releases = null;
      if (relResp && relResp.ok) {
        try { releases = await relResp.json(); } catch {}
      }
      if (Array.isArray(releases) && releases.length) {
        els.rnodeReleaseSelect.innerHTML = releases
          .map((r) => `<option value="${escapeHtml(r.version)}">v${escapeHtml(String(r.version).replace(/^v/, ''))}</option>`)
          .join('');
        els.rnodeReleaseSelect.value = info.version || releases[0].version;
        els.rnodeReleaseSelect.disabled = false;
      } else if (info.version && ![...els.rnodeReleaseSelect.options].some((o) => o.value)) {
        els.rnodeReleaseSelect.innerHTML = `<option value="${escapeHtml(info.version)}">v${escapeHtml(String(info.version).replace(/^v/, ''))}</option>`;
        els.rnodeReleaseSelect.disabled = false;
      }
    }

    let html = '<option value="">Choose your board</option>';
    info.variants.forEach((v) => {
      rnodeMetaByAsset.set(v.name, v);
      html += `<option value="${escapeHtml(v.name)}">${escapeHtml(v.label)}</option>`;
    });
    els.rnodeVariantSelect.innerHTML = html;
    els.rnodeVariantSelect.disabled = false;
    if (els.rnodeStatus) els.rnodeStatus.textContent = '';
    syncRnodeStatusVisibility();
    renderRnodeList();
    syncWorkbench();
  } catch (err) {
    if (els.rnodeList && ![...els.rnodeVariantSelect.options].filter(isRealRnodeOption).length) {
      els.rnodeList.innerHTML = '<p class="fl-board-empty">Could not load boards.</p>';
    }
  } finally {
    rnodeBrowseFetching = false;
  }
}

if (!hasWebSerial && els.rnodeReleaseSelect) {
  els.rnodeReleaseSelect.addEventListener('change', () => {
    const ver = els.rnodeReleaseSelect.value;
    if (ver) ensureRnodeCatalogLoadedForBrowse(ver);
  });
}

/* ── Handhelds State & Real Flash Handoff ───────────────── */
function currentHandheldRelease(board) {
  if (!HANDHELD_RELEASE_TAG) return null;
  return handheldRelease(board);
}

function clearHandheldInjectedUpload() {
  if (!handheldInjectedUpload) return;
  handheldInjectedUpload = false;
  if (els.fileInput) {
    els.fileInput.value = '';
    els.fileInput.dispatchEvent(new Event('change', { bubbles: true }));
  }
  $('#dropZone')?.classList.remove('has-file');
  if (els.fileName) els.fileName.textContent = '';
  if (els.fileSize) els.fileSize.textContent = '';
  if (els.eraseToggle) {
    els.eraseToggle.checked = savedCustomErase;
    if (typeof window.toggleErase === 'function') window.toggleErase(savedCustomErase);
  }
  savedCustomErase = false;
  if (els.flashBtn && activeTopTab === 'upload') {
    els.flashBtn.disabled = true;
    els.flashBtn.classList.remove('flash-btn--ready');
    els.flashBtn.classList.add('flash-btn--disabled');
  }
  if (els.flashBtnNote && activeTopTab === 'upload') {
    els.flashBtnNote.textContent = '';
  }
}

async function verifyHandheldFirmware(buffer, info, rel, pkg) {
  if (!buffer || buffer.byteLength === 0) {
    throw new Error('Downloaded firmware file is empty. Nothing has been flashed.');
  }
  if (!globalThis.crypto?.subtle) {
    throw new Error('Browser SHA-256 verification is unavailable. Nothing has been flashed.');
  }
  if (!info || info.board !== rel.board || info.version !== rel.tag || info.package !== pkg) {
    throw new Error('Firmware metadata does not match the selected device and release. Nothing has been flashed.');
  }
  if (Number.isSafeInteger(info.size) && buffer.byteLength !== info.size) {
    throw new Error('Firmware download size mismatch. Download it again. Nothing has been flashed.');
  }
  await verifyHandheldDownload(buffer, info);
  if ((info.fileName || '').endsWith('.bin')) {
    validateHandheldImage(new Uint8Array(buffer), { board: rel.board, package: pkg, version: rel.tag });
  }
}

async function fetchHandheldFile(board, pkg, note = () => {}) {
  const rel = currentHandheldRelease(board);
  const pkgInfo = rel ? handheldPackage(rel, pkg) : null;
  if (!rel || !pkgInfo) throw new Error('Firmware is unavailable. Nothing has been flashed.');
  const name = (HANDHELDS[board] || HANDHELDS.tdeck).name;
  const tag = rel.tag;
  const query = `source=handheld&device=${encodeURIComponent(board)}&version=${encodeURIComponent(tag)}&package=${encodeURIComponent(pkg)}`;
  const cacheKey = `${board}:${tag}:${pkg}`;

  note(`Checking ${name} ${tag}…`);
  let info = handheldInfoCache.get(cacheKey) || null;
  if (!info) {
    const infoResp = await fetch(`/api/firmware?${query}&info=true`);
    let parsed = null;
    try { parsed = await infoResp.json(); } catch {}
    if (!infoResp.ok) {
      throw new Error(parsed?.error || `Could not verify release metadata (HTTP ${infoResp.status}). Nothing has been flashed.`);
    }
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Incomplete handheld release metadata. Nothing has been flashed.');
    }
    info = parsed;
    if (info.sha256) handheldInfoCache.set(cacheKey, info);
  }

  note(`Downloading ${name} ${tag}…`);
  const resp = await fetch(`/api/firmware?${query}`);
  if (!resp.ok) throw new Error(`Download failed (HTTP ${resp.status}). Nothing has been flashed.`);
  const buffer = await resp.arrayBuffer();

  note('Verifying SHA-256…');
  await verifyHandheldFirmware(buffer, info, rel, pkg);
  return new File([buffer], info.fileName || pkgInfo.fileName, { type: 'application/octet-stream' });
}

// flasher.js asks for this when the connected handheld already runs another package.
window.handheldInstalledImage = async (board, pkg) => {
  if (!handheldInjectedUpload || activeTopTab !== 'handhelds' || board !== activeBoard || pkgChosen.has(board)) return null;
  const file = await fetchHandheldFile(board, pkg);
  boardPkg[board] = pkg;
  renderHandheld();
  updateUrlForHandheld();
  return file;
};

function renderHandheld() {
  const spec = HANDHELDS[activeBoard] || HANDHELDS.tdeck;
  const rel = currentHandheldRelease(activeBoard);
  const pkg = currentPkg(activeBoard);

  $$('#flHwBar [data-board]').forEach((btn) => {
    const on = btn.dataset.board === activeBoard;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-selected', String(on));
  });

  if (els.hwModes) els.hwModes.hidden = !spec.multiMode;
  if (els.hwSingle) els.hwSingle.hidden = spec.multiMode;
  if (spec.multiMode) {
    if (els.hwDescFull) els.hwDescFull.textContent = `Pick the mode each time the ${spec.shortName} starts.`;
    if (els.hwDescStandalone) els.hwDescStandalone.textContent = `Send and read messages on the ${spec.shortName} itself.`;
    $$('input[name="fl-hw-pkg"]').forEach((r) => { r.checked = r.value === pkg; });
  }

  if (els.hwLegacy && els.hwLegacyLink) {
    if (spec.legacy) {
      els.hwLegacy.hidden = false;
      els.hwLegacyLink.textContent = spec.legacy.label;
      els.hwLegacyLink.href = spec.legacy.href;
    } else {
      els.hwLegacy.hidden = true;
    }
  }

  if (els.crumb) {
    els.crumb.hidden = !(fromHandheldsCrumb && activeTopTab === 'handhelds');
    els.crumb.href = `/download.html#${activeBoard}`;
  }

  syncWorkbench();
}

$$('#flHwBar [data-board]').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (handheldFlashing) return;
    handheldError = '';
    activeBoard = btn.dataset.board || 'tdeck';
    renderHandheld();
    updateUrlForHandheld();
  });
});

$$('input[name="fl-hw-pkg"]').forEach((radio) => {
  radio.addEventListener('change', () => {
    if (!radio.checked || handheldFlashing) return;
    handheldError = '';
    boardPkg[activeBoard] = radio.value;
    pkgChosen.add(activeBoard);
    renderHandheld();
    updateUrlForHandheld();
  });
});

function updateUrlForHandheld() {
  if (activeTopTab !== 'handhelds') return;
  try {
    const u = new URL(location.href);
    u.searchParams.set('device', activeBoard);
    u.searchParams.set('package', currentPkg(activeBoard));
    u.hash = '';
    history.replaceState(history.state, '', u.pathname + u.search);
  } catch {}
}

els.hwFlashBtn?.addEventListener('click', async () => {
  if (!hasWebSerial || handheldFlashing) return;

  const rel = currentHandheldRelease(activeBoard);
  const pkg = currentPkg(activeBoard);
  const pkgInfo = rel ? handheldPackage(rel, pkg) : null;
  if (!rel || !pkgInfo) {
    handheldError = 'Automatic handheld flashing is currently paused. Use Custom to flash a local .bin.';
    syncWorkbench();
    return;
  }

  handheldError = '';

  // Step 1: Connect USB device first — never flash straight out of the browser picker.
  if (!isUsbConnected()) {
    if (typeof window.connectDevice !== 'function') return;
    handheldFlashing = true;
    els.hwFlashBtn.disabled = true;
    els.hwFlashBtn.textContent = 'Connecting…';
    try {
      await window.connectDevice();
      await waitForPortChoice();
    } finally {
      handheldFlashing = false;
      syncWorkbench();
    }
    return;
  }

  // Step 2: Explicit Flash click on the already-confirmed USB device.
  handheldFlashing = true;
  els.hwFlashBtn.disabled = true;
  els.hwFlashBtn.textContent = 'Preparing…';

  try {
    const file = await fetchHandheldFile(activeBoard, pkg, (text) => {
      if (els.hwNote) els.hwNote.textContent = text;
    });

    injectingHandheldUpload = true;
    try {
      if (!handheldInjectedUpload) {
        savedCustomErase = Boolean(els.eraseToggle?.checked);
      }
      if (els.tabUpload) els.tabUpload.click();
      setTopTab('handhelds', { triggerNative: false });

      const erase = Boolean(els.hwEraseToggle?.checked);
      if (els.eraseToggle && els.eraseToggle.checked !== erase) {
        els.eraseToggle.checked = erase;
        if (typeof window.toggleErase === 'function') window.toggleErase(erase);
      }

      const dt = new DataTransfer();
      dt.items.add(file);
      if (els.fileInput) {
        els.fileInput.files = dt.files;
        els.fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      }
      handheldInjectedUpload = true;
    } finally {
      injectingHandheldUpload = false;
    }

    if (els.hwNote) els.hwNote.textContent = '';
    if (typeof window.startFlash === 'function') await window.startFlash();
  } catch (err) {
    handheldError = err?.message || 'Could not verify or fetch firmware. Nothing has been flashed.';
    if (els.hwNote) els.hwNote.textContent = handheldError;
  } finally {
    handheldFlashing = false;
    syncWorkbench();
  }
});

let flashBtnObs = null;
let flashBtnNoteObs = null;
let statusTextObs = null;
let provisionValObs = null;
let syncingNativeBtn = false;

function isUsbConnected() {
  return Boolean(els.statusDot?.classList.contains('connect-status__dot--on'));
}

function syncConnectedStatusLabel() {
  if (!els.statusText || !isUsbConnected()) return;
  const txt = (els.statusText.textContent || '').trim();
  if (txt && txt !== 'Connected') {
    els.statusText.title = txt.replace(/\s*·\s*checked$/i, '');
    els.statusText.textContent = 'Connected';
    statusTextObs?.takeRecords();
  }
}

const IDLE_FILLER_NOTES = new Set([
  'Choose your board and band.',
  'Choose a .bin or .zip file.',
  'You\u2019ll choose your USB device next.',
  'Keep this tab open until it finishes.'
]);

function scrubIdleNote(fbn) {
  if (!fbn) return;
  const txt = fbn.textContent.trim();
  if (txt && (IDLE_FILLER_NOTES.has(txt) || txt.includes('USB device next'))) {
    fbn.textContent = '';
  }
}

function applyFlashBtnState(fb, { disabled, ready, label }) {
  if (typeof disabled === 'boolean' && fb.disabled !== disabled) {
    fb.disabled = disabled;
  }
  if (typeof ready === 'boolean') {
    if (fb.classList.contains('flash-btn--ready') !== ready) {
      fb.classList.toggle('flash-btn--ready', ready);
    }
    if (fb.classList.contains('flash-btn--disabled') !== !ready) {
      fb.classList.toggle('flash-btn--disabled', !ready);
    }
  }
  if (label !== undefined && fb.textContent.trim() !== label) {
    fb.textContent = label;
  }
}

function syncNativeActionButton() {
  if (syncingNativeBtn) return;
  const fb = els.flashBtn;
  const fbn = els.flashBtnNote;
  if (!fb || activeTopTab === 'handhelds') return;

  const isFlashing = fb.classList.contains('flash-btn--flashing') ||
    els.flashProgress?.classList.contains('active') ||
    els.flashResult?.classList.contains('active');
  if (pendingRnodeInstall || isFlashing) return;

  syncingNativeBtn = true;
  try {
    const connected = isUsbConnected();

    if (activeTopTab === 'rnode') {
      const hasBoard = Boolean(selectedRnodeAsset());
      if (!hasBoard) return;
      if (!hasWebSerial) {
        applyFlashBtnState(fb, { disabled: true, ready: false, label: 'Requires Chrome or Edge' });
        if (fbn && fbn.textContent !== '') fbn.textContent = '';
        return;
      }
      const hasError = els.rnodeStatus?.classList.contains('is-error');
      if (hasError) return;

      const label = connected ? 'Flash' : 'Connect →';
      applyFlashBtnState(fb, { disabled: false, ready: true, label });
      scrubIdleNote(fbn);
      return;
    }

    if (activeTopTab === 'upload') {
      const hasFile = Boolean(els.fileName?.textContent?.trim());
      if (!hasFile) {
        applyFlashBtnState(fb, { disabled: true, ready: false });
        return;
      }
      if (!hasWebSerial) {
        applyFlashBtnState(fb, { disabled: true, ready: false, label: 'Requires Chrome or Edge' });
        if (fbn && fbn.textContent !== '') fbn.textContent = '';
        return;
      }
      if (!fb.disabled) {
        const label = connected ? 'Flash' : 'Connect →';
        applyFlashBtnState(fb, { label });
      }
      scrubIdleNote(fbn);
      return;
    }

    if (activeTopTab === 'rsnode') {
      const hasBoard = Boolean(els.rsnodeBoardSelect?.value);
      if (!hasBoard || !hasWebSerial) return;
      if (!connected && !fb.disabled) {
        applyFlashBtnState(fb, { label: 'Connect →' });
      }
      scrubIdleNote(fbn);
    }
  } finally {
    flashBtnObs?.takeRecords();
    flashBtnNoteObs?.takeRecords();
    syncingNativeBtn = false;
  }
}

function waitForPortChoice() {
  return new Promise((resolve) => {
    const dot = els.statusDot;
    if (!dot) { resolve(false); return; }
    if (!dot.classList.contains('connect-status__dot--waiting')) {
      resolve(dot.classList.contains('connect-status__dot--on'));
      return;
    }
    const obs = new MutationObserver(() => {
      if (!dot.classList.contains('connect-status__dot--waiting')) {
        obs.disconnect();
        resolve(dot.classList.contains('connect-status__dot--on'));
      }
    });
    obs.observe(dot, { attributes: true, attributeFilter: ['class'] });
  });
}

function waitForRnodeReady(targetAsset) {
  return new Promise((resolve) => {
    const st = els.rnodeStatus;
    const done = (res) => {
      obs.disconnect();
      els.rnodeVariantSelect?.removeEventListener('change', onChange);
      resolve(res);
    };
    const check = () => {
      if (activeTopTab !== 'rnode' || els.rnodeVariantSelect?.value !== targetAsset) return 'aborted';
      if (st?.classList.contains('is-ready')) return 'ready';
      if (st?.classList.contains('is-error')) return 'error';
      return null;
    };
    const onChange = () => {
      const res = check();
      if (res) done(res);
    };
    const obs = new MutationObserver(onChange);
    const initial = check();
    if (initial) { resolve(initial); return; }
    if (st) obs.observe(st, { attributes: true, childList: true, characterData: true, subtree: true });
    els.rnodeVariantSelect?.addEventListener('change', onChange);
  });
}

function installSeamlessStartFlash() {
  if (typeof window.startFlash !== 'function' || window.startFlash.__flWrapped) return;
  const origStartFlash = window.startFlash;
  const wrapped = async function () {
    if (pendingRnodeInstall) return;
    if (activeTopTab === 'upload' && !els.fileName?.textContent?.trim()) return;

    // Step 1: If no USB device is connected yet, ONLY connect it and STOP.
    // Never start flashing directly out of the browser USB picker.
    if (hasWebSerial && !isUsbConnected() && typeof window.connectDevice === 'function') {
      pendingRnodeInstall = true;
      const fb = els.flashBtn;
      if (fb) {
        fb.disabled = true;
        fb.classList.remove('flash-btn--ready');
        fb.classList.add('flash-btn--disabled');
        fb.textContent = 'Connecting…';
      }
      try {
        await window.connectDevice();
        await waitForPortChoice();
      } finally {
        pendingRnodeInstall = false;
        syncWorkbench();
      }
      return;
    }

    // Step 2: Explicit Flash click on an already-connected USB device.
    // If RNode background RAM fetch is still finishing, wait silently then flash.
    const asset = selectedRnodeAsset();
    const rnodeFetching = activeTopTab === 'rnode' && hasWebSerial && Boolean(asset) &&
      !els.rnodeStatus?.classList.contains('is-ready') &&
      !els.rnodeStatus?.classList.contains('is-error');

    if (rnodeFetching) {
      pendingRnodeInstall = true;
      let shouldFlash = false;
      const fb = els.flashBtn;
      if (fb) {
        fb.disabled = true;
        fb.classList.remove('flash-btn--ready');
        fb.classList.add('flash-btn--disabled');
        fb.textContent = 'Preparing…';
      }
      try {
        const readyState = await waitForRnodeReady(asset);
        shouldFlash = readyState === 'ready';
      } finally {
        pendingRnodeInstall = false;
        if (!shouldFlash) syncWorkbench();
      }
      if (!shouldFlash) return;
    }

    return origStartFlash.apply(this, arguments);
  };
  wrapped.__flWrapped = true;
  window.startFlash = wrapped;
}
function placeProvisionExpand(targetSlot) {
  if (els.provisionExpand && targetSlot && els.provisionExpand.parentElement !== targetSlot) {
    targetSlot.appendChild(els.provisionExpand);
  }
}

let syncWorkbenchRaf = 0;
function scheduleSyncWorkbench() {
  if (syncWorkbenchRaf) return;
  if (typeof requestAnimationFrame !== 'function') {
    syncWorkbench();
    return;
  }
  syncWorkbenchRaf = requestAnimationFrame(() => {
    syncWorkbenchRaf = 0;
    syncWorkbench();
  });
}

function syncWorkbench() {
  if (syncWorkbenchRaf) {
    cancelAnimationFrame(syncWorkbenchRaf);
    syncWorkbenchRaf = 0;
  }
  if (!els.benchTitle) return;
  syncConnectedStatusLabel();

  const readyOpen = Boolean(els.rsnodeReady && !els.rsnodeReady.hidden);
  const rsnodeUnlocked = Boolean(els.rsnodeBoardPicker && !els.rsnodeBoardPicker.hidden);
  const rsnodeLocked = activeTopTab === 'rsnode' && !rsnodeUnlocked && !readyOpen;
  const resultOpen = Boolean(els.flashResult?.classList.contains('active'));
  const resultComplete = Boolean(resultOpen && els.flashResult?.classList.contains('flash-result--complete'));
  const busyOrResult = Boolean(
    els.flashProgress?.classList.contains('active') ||
    resultOpen ||
    els.flashBtn?.classList.contains('flash-btn--flashing') ||
    handheldFlashing
  );

  els.grid?.classList.toggle('is-ready', readyOpen);
  els.grid?.classList.toggle('is-single', rsnodeLocked);
  els.bench?.classList.toggle('is-complete', resultComplete && activeTopTab !== 'rsnode');

  if (els.benchHead) els.benchHead.hidden = readyOpen;
  if (els.benchPrepText) els.benchPrepText.hidden = readyOpen || busyOrResult;
  if (els.hwAction) els.hwAction.hidden = activeTopTab !== 'handhelds' || readyOpen || resultOpen;
  if (els.nativeAction) els.nativeAction.hidden = activeTopTab === 'handhelds' || readyOpen || resultOpen;
  if (els.bandRow && activeTopTab !== 'rnode') els.bandRow.hidden = true;

  if (readyOpen || rsnodeLocked) {
    els.bench?.classList.remove('is-empty');
    if (els.benchDownload) els.benchDownload.hidden = true;
    if (els.benchSep1) els.benchSep1.hidden = true;
    if (els.benchNotes) els.benchNotes.hidden = true;
    if (els.benchSep2) els.benchSep2.hidden = true;
    return;
  }

  if (activeTopTab === 'handhelds') {
    placeProvisionExpand(els.customProvSlot);
    els.bench?.classList.remove('is-empty');
    const spec = HANDHELDS[activeBoard] || HANDHELDS.tdeck;
    const rel = currentHandheldRelease(activeBoard);
    const pkg = currentPkg(activeBoard);
    const pkgInfo = rel ? handheldPackage(rel, pkg) : null;
    const tag = rel?.tag || null;
    const hwAvailable = Boolean(rel && pkgInfo && tag);

    els.benchTitle.textContent = spec.name;
    els.benchMeta.textContent = [PKG_LABELS[pkg] || pkg, tag].filter(Boolean).join(' · ');
    if (els.benchPrepText) {
      els.benchPrepText.hidden = busyOrResult || !hwAvailable;
      els.benchPrepText.innerHTML = busyOrResult || !hwAvailable ? '' : spec.prep;
    }

    if (els.hwFlashBtn) {
      const canFlash = hasWebSerial && hwAvailable;
      els.hwFlashBtn.disabled = !canFlash || handheldFlashing;
      els.hwFlashBtn.classList.toggle('flash-btn--disabled', !canFlash);
      els.hwFlashBtn.classList.toggle('flash-btn--ready', canFlash);
      if (!handheldFlashing) {
        els.hwFlashBtn.textContent = !hwAvailable
          ? 'Temporarily unavailable'
          : (!hasWebSerial
            ? 'Requires Chrome or Edge'
            : (isUsbConnected() ? 'Flash' : 'Connect →'));
      }
    }
    if (els.hwNote && !handheldFlashing) {
      els.hwNote.textContent = handheldError || (
        !hwAvailable
          ? 'Automatic handheld flashing is currently paused. Use Custom to flash a local .bin.'
          : (hasWebSerial
            ? ''
            : 'Download .bin below to flash in Chrome or Edge.')
      );
    }

    if (hwAvailable) {
      const query = `source=handheld&device=${encodeURIComponent(activeBoard)}&package=${encodeURIComponent(pkg)}&version=${encodeURIComponent(tag)}`;
      if (els.benchDownload) {
        els.benchDownload.hidden = false;
        els.benchDownload.textContent = pkgInfo.fileName.endsWith('.zip') ? 'Download .zip' : 'Download .bin';
        els.benchDownload.href = `/api/firmware?${query}`;
      }
      if (els.benchSep1) els.benchSep1.hidden = false;
      if (els.benchNotes) {
        els.benchNotes.hidden = false;
        els.benchNotes.href = `https://github.com/${rel.repo}/releases/tag/${encodeURIComponent(tag)}`;
      }
      if (els.benchSep2) els.benchSep2.hidden = false;
    } else {
      if (els.benchDownload) els.benchDownload.hidden = true;
      if (els.benchSep1) els.benchSep1.hidden = true;
      if (els.benchNotes) els.benchNotes.hidden = true;
      if (els.benchSep2) els.benchSep2.hidden = true;
    }
    if (els.benchGuide) {
      els.benchGuide.textContent = 'Guide ↗';
      els.benchGuide.href = 'https://docs.ratspeak.org/docs/hardware/flashing-firmware';
    }
    return;
  }

  if (activeTopTab === 'rnode') {
    placeProvisionExpand(els.repairEepromSlot);
    if (els.provisionExpand) els.provisionExpand.hidden = false;
    const asset = selectedRnodeAsset();
    const opt = asset ? els.rnodeVariantSelect?.selectedOptions?.[0] : null;
    const label = asset ? (opt?.textContent || asset) : '';
    const ver = els.rnodeReleaseSelect?.value || '';
    const verLabel = ver ? `v${ver.replace(/^v/, '')}` : '';
    const panelEl = $('#flashPanel');
    if (panelEl) panelEl.dataset.boardSelected = asset ? 'true' : 'false';

    if (!asset) {
      els.bench?.classList.toggle('is-empty', !busyOrResult);
      els.benchTitle.textContent = 'Select your board';
      els.benchMeta.textContent = hasWebSerial ? '' : 'Download only';
      if (els.benchPrepText) {
        els.benchPrepText.textContent = '';
        els.benchPrepText.hidden = true;
      }
      if (els.benchDownload) els.benchDownload.hidden = true;
      if (els.benchSep2) els.benchSep2.hidden = true;
    } else {
      els.bench?.classList.remove('is-empty');
      const info = classifyRnodeVariant(asset, label);
      els.benchTitle.textContent = label;
      els.benchMeta.textContent = [verLabel ? `RNode ${verLabel}` : '', info.chip].filter(Boolean).join(' · ');
      if (els.benchPrepText) {
        els.benchPrepText.hidden = busyOrResult;
        els.benchPrepText.textContent = busyOrResult
          ? ''
          : (info.isNrf
            ? 'Press RESET after transfer, then click Finish setup.'
            : 'Hold BOOT while plugging in if needed.');
      }
      if (els.benchDownload) {
        const verParam = ver ? `&version=${encodeURIComponent(ver)}` : '';
        els.benchDownload.hidden = false;
        els.benchDownload.textContent = 'Download .zip';
        els.benchDownload.href = `/api/firmware?source=rnode&asset=${encodeURIComponent(asset)}${verParam}`;
      }
      if (els.benchSep2) els.benchSep2.hidden = false;
      syncNativeActionButton();
    }
    syncBandPills();
    if (els.benchSep1) els.benchSep1.hidden = true;
    if (els.benchNotes) els.benchNotes.hidden = true;
    if (els.benchGuide) {
      els.benchGuide.textContent = 'Guide ↗';
      els.benchGuide.href = 'https://docs.ratspeak.org/docs/hardware/flashing-firmware';
    }
    return;
  }

  if (activeTopTab === 'rsnode') {
    placeProvisionExpand(els.customProvSlot);
    const uf2Active = Boolean(els.rsnodeUf2 && !els.rsnodeUf2.hidden);
    const boardOpt = els.rsnodeBoardSelect?.selectedOptions?.[0];
    const boardName = els.rsnodeBoardSelect?.value ? boardOpt?.textContent : '';

    els.bench?.classList.toggle('is-empty', !boardName && !busyOrResult);
    els.benchTitle.textContent = boardName || 'Select your board';
    els.benchMeta.textContent = uf2Active
      ? 'UF2 mass-storage install'
      : (boardName ? 'USB install or keep-data update' : '');
    if (els.benchPrepText) {
      els.benchPrepText.textContent = '';
      els.benchPrepText.hidden = true;
    }
    if (els.nativeAction) els.nativeAction.hidden = uf2Active || resultOpen;
    if (els.benchDownload) els.benchDownload.hidden = true;
    if (els.benchSep1) els.benchSep1.hidden = true;
    if (els.benchNotes) els.benchNotes.hidden = true;
    if (els.benchSep2) els.benchSep2.hidden = true;
    if (els.benchGuide) {
      els.benchGuide.textContent = 'Beta guide ↗';
      els.benchGuide.href = '/rsnode.html';
    }
    syncNativeActionButton();
    return;
  }

  if (activeTopTab === 'upload') {
    placeProvisionExpand(els.customProvSlot);
    if (els.provisionExpand) {
      els.provisionExpand.hidden = !Boolean($('#provisionToggle')?.checked);
    }
    const fname = els.fileName?.textContent?.trim() || '';
    const fsize = els.fileSize?.textContent?.trim() || '';
    const offset = els.customOffset?.value?.trim() || 'Auto';
    const erase = els.eraseToggle?.checked ? 'On' : 'Off';

    els.bench?.classList.toggle('is-empty', !fname && !busyOrResult);
    els.benchTitle.textContent = fname || 'Choose a firmware file';
    els.benchMeta.textContent = fname
      ? `${fsize ? `${fsize} · ` : ''}Offset ${offset} · Erase ${erase}`
      : '.bin or .zip · ESP32 / ESP32-S3';
    if (els.benchPrepText) {
      els.benchPrepText.hidden = !fname || busyOrResult;
      els.benchPrepText.textContent = fname && !busyOrResult ? 'Hold BOOT while plugging in if needed.' : '';
    }
    if (els.benchDownload) els.benchDownload.hidden = true;
    if (els.benchSep1) els.benchSep1.hidden = true;
    if (els.benchNotes) els.benchNotes.hidden = true;
    if (els.benchSep2) els.benchSep2.hidden = true;
    if (els.benchGuide) {
      els.benchGuide.textContent = 'Guide ↗';
      els.benchGuide.href = 'https://docs.ratspeak.org/docs/hardware/flashing-firmware';
    }
    syncNativeActionButton();
  }
}

/* ── Unified 4-Tab Switching ────────────────────────────── */
function setTopTab(tab, { triggerNative = true } = {}) {
  if (!['handhelds', 'rnode', 'rsnode', 'upload'].includes(tab)) tab = 'rnode';
  activeTopTab = tab;
  const panelEl = $('#flashPanel');
  if (panelEl) panelEl.dataset.flTab = tab;

  const isHw = tab === 'handhelds';
  if (els.tabHandhelds) {
    els.tabHandhelds.classList.toggle('is-active', isHw);
    els.tabHandhelds.setAttribute('aria-selected', String(isHw));
    els.tabHandhelds.tabIndex = isHw ? 0 : -1;
  }

  if (isHw) {
    [els.tabRnode, els.tabRsnode, els.tabUpload].forEach((t) => {
      if (!t) return;
      t.classList.remove('is-active');
      t.setAttribute('aria-selected', 'false');
      t.tabIndex = -1;
    });
    if (els.hwPane) els.hwPane.hidden = false;
    if (els.fwCustom) els.fwCustom.hidden = true;
    if (els.flashRepair) els.flashRepair.hidden = true;
    if (els.rsnodeViews) els.rsnodeViews.hidden = true;
    if (els.rsnodeSteps) els.rsnodeSteps.hidden = true;
    const manage = $('#rsnodeManage');
    const panel = $('#flashPanel');
    if (manage) manage.hidden = true;
    if (panel) panel.hidden = false;
    renderHandheld();
  } else {
    if (els.hwPane) els.hwPane.hidden = true;
    if (els.fwCustom) els.fwCustom.hidden = false;
    if (els.flashRepair) els.flashRepair.hidden = tab !== 'rnode';
    if (els.crumb) els.crumb.hidden = true;
    if (triggerNative) {
      const targetBtn = tab === 'rnode' ? els.tabRnode : tab === 'rsnode' ? els.tabRsnode : els.tabUpload;
      targetBtn?.click();
    }
    if (tab === 'upload' && !injectingHandheldUpload) {
      clearHandheldInjectedUpload();
    } else if (tab === 'rnode' || tab === 'rsnode') {
      savedCustomErase = false;
    }
    if (tab === 'rnode') {
      ensureRnodeCatalogLoadedForBrowse();
      renderRnodeList();
      syncBandPills();
      syncRnodeStatusVisibility();
    }
    syncWorkbench();
  }
}

els.tabHandhelds?.addEventListener('click', () => {
  handheldError = '';
  setTopTab('handhelds');
  updateUrlForHandheld();
});

[els.tabRnode, els.tabRsnode, els.tabUpload].forEach((btn) => {
  btn?.addEventListener('click', () => {
    if (injectingHandheldUpload) return;
    const src = btn.dataset.source;
    if (!src) return;
    handheldError = '';
    activeTopTab = src;
    const panelEl = $('#flashPanel');
    if (panelEl) panelEl.dataset.flTab = src;
    if (els.tabHandhelds) {
      els.tabHandhelds.classList.remove('is-active');
      els.tabHandhelds.setAttribute('aria-selected', 'false');
      els.tabHandhelds.tabIndex = -1;
    }
    if (els.hwPane) els.hwPane.hidden = true;
    if (els.fwCustom) els.fwCustom.hidden = false;
    if (els.flashRepair) els.flashRepair.hidden = src !== 'rnode';
    if (els.crumb) els.crumb.hidden = true;
    if (src === 'upload') {
      clearHandheldInjectedUpload();
    } else {
      savedCustomErase = false;
    }
    if (src === 'rnode') {
      ensureRnodeCatalogLoadedForBrowse();
      requestAnimationFrame(() => { renderRnodeList(); syncBandPills(); syncRnodeStatusVisibility(); syncWorkbench(); });
    } else {
      requestAnimationFrame(syncWorkbench);
    }
  });
});

function watchDom() {
  if (els.rnodeVariantSelect) {
    new MutationObserver(() => {
      renderRnodeList();
      syncBandPills();
      syncWorkbench();
    }).observe(els.rnodeVariantSelect, { childList: true, attributes: true });
    els.rnodeVariantSelect.addEventListener('change', () => {
      renderRnodeList();
      syncBandPills();
      syncWorkbench();
    });
  }
  if (els.rnodeBandSelect) {
    new MutationObserver(() => { syncBandPills(); syncWorkbench(); }).observe(els.rnodeBandSelect, { childList: true, attributes: true });
  }
  if (els.rnodeStatus) {
    new MutationObserver(() => {
      syncRnodeStatusVisibility();
      scheduleSyncWorkbench();
    }).observe(els.rnodeStatus, { childList: true, characterData: true, subtree: true });
  }
  if (els.provisionBoardValue) {
    const tightenProvisionPlaceholder = () => {
      if ((els.provisionBoardValue.textContent || '').startsWith('Choose an RNode firmware variant')) {
        els.provisionBoardValue.textContent = 'Set manually';
        provisionValObs?.takeRecords();
      }
    };
    tightenProvisionPlaceholder();
    provisionValObs = new MutationObserver(tightenProvisionPlaceholder);
    provisionValObs.observe(els.provisionBoardValue, { childList: true, characterData: true, subtree: true });
  }
  if (els.flashBtn) {
    flashBtnObs = new MutationObserver(syncNativeActionButton);
    flashBtnObs.observe(els.flashBtn, { attributes: true, attributeFilter: ['disabled', 'class'], childList: true, characterData: true, subtree: true });
  }
  if (els.flashBtnNote) {
    flashBtnNoteObs = new MutationObserver(syncNativeActionButton);
    flashBtnNoteObs.observe(els.flashBtnNote, { childList: true, characterData: true, subtree: true });
  }
  if (els.statusText) {
    statusTextObs = new MutationObserver(syncConnectedStatusLabel);
    statusTextObs.observe(els.statusText, { childList: true, characterData: true, subtree: true });
  }
  [els.rnodeReleaseSelect, els.rsnodeBoardPicker, els.rsnodeUf2, els.rsnodeReady, els.fileName, els.deviceInfo, els.statusDot].forEach((node) => {
    if (!node) return;
    new MutationObserver(scheduleSyncWorkbench).observe(node, { attributes: true, childList: true, characterData: true, subtree: true });
  });
  [els.flashProgress, els.flashResult].forEach((node) => {
    if (!node) return;
    new MutationObserver(scheduleSyncWorkbench).observe(node, { attributes: true, attributeFilter: ['class'] });
  });
  els.rsnodeBoardSelect?.addEventListener('change', syncWorkbench);
  els.customOffset?.addEventListener('input', syncWorkbench);
  els.eraseToggle?.addEventListener('change', syncWorkbench);
  els.fileInput?.addEventListener('change', () => {
    if (!injectingHandheldUpload && els.fileInput.files?.length > 0) {
      handheldInjectedUpload = false;
    }
  });
  if (els.tabUpload) {
    new MutationObserver(() => {
      if (!injectingHandheldUpload && els.tabUpload.classList.contains('is-active') && els.hwPane?.hidden) {
        if (activeTopTab !== 'upload') activeTopTab = 'upload';
        if (handheldInjectedUpload) {
          clearHandheldInjectedUpload();
          syncWorkbench();
        }
      }
    }).observe(els.tabUpload, { attributes: true, attributeFilter: ['class'] });
  }
}

/* ── Compact Reactive Technical Log Formatter ───────────── */
function shortHex(hex) {
  const clean = String(hex || '').replace(/^0x0*/i, '');
  return `0x${clean || '0'}`;
}

function compactLogLine(raw) {
  let s = String(raw || '').replace(/\r/g, '').trim();
  if (!s) return '';
  // Strip verbose esptool-js / flasher boilerplate while keeping full technical signal
  s = s.replace(/^>\s*/, '');
  const wrote = s.match(/^Wrote\s+(\d+)\s+bytes\s+\((\d+)\s+compressed\)\s+at\s+(0x[0-9a-f]+)\s+in\s+([\d.]+)\s+seconds\s+\(effective\s+([\d.]+)\s*kbit\/s\)\.?\.?\.?$/i);
  if (wrote) return `Wrote ${shortHex(wrote[3])} · ${wrote[4]}s (${Math.round(Number(wrote[5]))} kb/s)`;
  const comp = s.match(/^Compressed\s+(\d+)\s+bytes\s+to\s+(\d+)\.?\.?\.?$/i);
  if (comp) return `Compressed ${Math.round(Number(comp[1]) / 1024)} KB → ${Math.round(Number(comp[2]) / 1024)} KB`;
  const baud = s.match(/^Changing baud rate to\s+(\d+)/i);
  if (baud) return `Baud ${baud[1]}`;
  if (/^Changed\.?$/i.test(s)) return '';
  if (/^Hash of data verified\.?$/i.test(s)) return '✓ Hash verified';
  if (/^Configuring flash size\.{0,3}$/i.test(s)) return 'Configuring flash…';
  if (/^Uploading stub\.{0,3}$/i.test(s)) return 'Uploading stub…';
  if (/^Running stub\.{0,3}$/i.test(s)) return 'Running stub…';
  if (/^Stub running\.{0,3}$/i.test(s)) return 'Stub running';
  if (/^Hard resetting via RTS pin\.{0,3}$/i.test(s)) return 'Resetting board…';
  return s;
}

let formattingLog = false;
function setupLogFormatter() {
  const log = els.progressLog;
  if (!log) return;

  const appendCleanLine = (text, cls, isWrite) => {
    const prev = log.lastElementChild;
    if (isWrite && prev && prev.classList.contains('fl-log-write')) {
      prev.textContent = text;
      return;
    }
    const el = document.createElement('span');
    el.dataset.flFmt = '1';
    if (isWrite) el.className = 'fl-log-write';
    else if (cls) el.className = cls;
    else if (text === '✓ Hash verified') el.className = 'log-green';
    el.textContent = text;
    log.appendChild(el);
  };

  let obs = null;
  let scrollRaf = 0;
  const scheduleLogScroll = () => {
    if (scrollRaf) return;
    if (typeof requestAnimationFrame !== 'function') {
      log.scrollTop = log.scrollHeight;
      return;
    }
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = 0;
      log.scrollTop = log.scrollHeight;
    });
  };
  const processAdded = (nodes) => {
    if (formattingLog) return;
    formattingLog = true;
    try {
      let touched = false;
      for (const node of nodes) {
        if (node.nodeType !== 1 || node.parentElement !== log || node.dataset?.flFmt) continue;
        touched = true;
        const cls = node.className || '';
        const raw = (node.textContent || '').replace(/\r/g, '');
        node.remove();

        for (const piece of raw.split(/\n+/)) {
          const trimmed = piece.trim();
          if (!trimmed) continue;

          // Collapse esptool-js connect polling dots (., _, ...._____) onto previous Connecting line
          if (/^[._\s]+$/.test(trimmed)) {
            const prev = log.lastElementChild;
            if (prev && /^Connecting/i.test(prev.textContent || '')) {
              prev.textContent = 'Connecting…';
            }
            continue;
          }

          // Collapse carriage-return "Writing at 0x... (54%)" into ONE live-updating line per partition
          const writeMatches = [...trimmed.matchAll(/Writing at\s+(0x[0-9a-f]+)\.{0,3}(?:\s*\((\d+%)\))?/gi)];
          if (writeMatches.length) {
            const last = writeMatches[writeMatches.length - 1];
            const addr = shortHex(last[1]);
            const pct = last[2] || '';
            appendCleanLine(pct ? `Writing ${addr} · ${pct}` : `Writing ${addr}…`, '', true);
            continue;
          }

          // Handle split "(54%)" chunk appended right after "Writing 0x..."
          const pctOnly = trimmed.match(/^\((\d+%)\)$/);
          if (pctOnly) {
            const prev = log.lastElementChild;
            if (prev && prev.classList.contains('fl-log-write')) {
              const addrMatch = (prev.textContent || '').match(/0x[0-9a-f]+/i);
              prev.textContent = addrMatch ? `Writing ${addrMatch[0]} · ${pctOnly[1]}` : `Writing · ${pctOnly[1]}`;
              continue;
            }
          }

          const line = compactLogLine(trimmed);
          if (line) appendCleanLine(line, cls, false);
        }
      }
      if (touched) scheduleLogScroll();
      obs?.takeRecords();
    } finally {
      formattingLog = false;
    }
  };

  obs = new MutationObserver((mutations) => {
    const added = [];
    for (const m of mutations) {
      for (const n of m.addedNodes) added.push(n);
    }
    if (added.length) processAdded(added);
  });
  obs.observe(log, { childList: true });
}

function boot() {
  installSeamlessStartFlash();
  setupLogFormatter();
  watchDom();
  const url = new URL(location.href);
  const rawDevice = (url.searchParams.get('device') || '').toLowerCase();
  const rawPkg = (url.searchParams.get('package') || '').toLowerCase();
  const rawSource = (url.searchParams.get('source') || '').toLowerCase();
  const rawHash = (url.hash || '').replace('#', '').toLowerCase();

  const resolvedHw = HANDHELD_ALIASES[rawDevice] || HANDHELD_ALIASES[rawHash];
  if (resolvedHw) {
    activeBoard = resolvedHw;
    if (HANDHELDS[resolvedHw].multiMode && ['full', 'standalone', 'rnode'].includes(rawPkg)) {
      boardPkg[resolvedHw] = rawPkg;
      if (rawPkg !== DEFAULT_PKG[resolvedHw]) pkgChosen.add(resolvedHw);
    }
    fromHandheldsCrumb = true;
    setTopTab('handhelds', { triggerNative: false });
    return;
  }

  if (rawHash === 'handhelds' || rawSource === 'handhelds') {
    setTopTab('handhelds', { triggerNative: false });
    return;
  }
  if (rawSource === 'rsnode' || rawHash === 'rsnode') {
    setTopTab('rsnode', { triggerNative: true });
    return;
  }
  if (rawSource === 'upload' || rawSource === 'custom' || rawHash === 'upload' || rawHash === 'custom') {
    setTopTab('upload', { triggerNative: true });
    return;
  }

  setTopTab('rnode', { triggerNative: false });
  ensureRnodeCatalogLoadedForBrowse();
  setTimeout(() => { renderRnodeList(); syncBandPills(); syncRnodeStatusVisibility(); syncWorkbench(); }, 180);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

boot();
