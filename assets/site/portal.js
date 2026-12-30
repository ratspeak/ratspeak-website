// Ratspeak Holder Portal — 2026 Unified Module
// Production Base wallet pairing, permanent holder badges, and admin-only voting.

import {
  BADGE_CLAIM_TYPES,
  BADGE_TIERS,
  CODE_LENGTH,
  CODE_TTL_MS,
  DELIVERY_STATUSES,
  REGISTRY_DOMAIN,
  REGISTRATION_TYPES,
  UNLINK_TYPES,
  canEnterCode,
  canResend,
  canonicalBadgeClaimMessage,
  canonicalRegistrationMessage,
  canonicalUnlinkMessage,
  isCodeExpired,
  isCodeShaped,
  isDeliveryComplete,
  normalizeBadge,
  normalizeCode,
  normalizeLxmfAddress,
  serializableMessage,
  shortLxmfAddress
} from '/lib/identity-core.js';
import {
  DEFAULT_POLLS as SHARED_DEFAULT_POLLS,
  SNAPSHOT_BLOCK as DEFAULT_SNAPSHOT_BLOCK,
  TOKEN_ADDRESS as RATSPEAK_TOKEN_ADDRESS,
  VOTE_DOMAIN,
  VOTE_KIND,
  VOTE_STRATEGY,
  VOTE_TYPES,
  cleanText,
  isEligibleBalance,
  isPollClosed,
  normalizeCloseTime,
  normalizePollState,
  pollWinnerChoice,
  serializableVoteMessage,
  slugify
} from '/lib/vote-core.js';
import {
  connectWallet,
  currentAccount,
  initWallet,
  onAccountChange,
  signTypedData
} from '/assets/js/portal-wallet.js';

const IDENTITY_API_URL = '/api/identity';
const PROPOSAL_API_URL = '/api/proposals';
const SNAPSHOT_API_URL = '/api/snapshot';
const VOTE_API_URL = '/api/votes';
const PORTAL_SENDER_HASH = 'e2c06d8e7aab1cab71a43ab844717681';
const VID_STORE_KEY = 'ratspeak-portal-verification';
const REG_STORE_KEY = 'ratspeak-portal-registered';
const POLL_STORE_KEY = 'ratspeak-community-poll-proposals-v2';
const ADMIN_TOKEN_KEY = 'ratspeak-community-poll-admin-token';
const POLL_MS = 2500;
const RESULTS_POLL_MS = 30000;

const URL_PARAMS = new URLSearchParams(window.location.search);

/* ── Shared State ───────────────────────────────────────── */
let account = null;
let sharedBadge = 'none';
let activeTab = 'identity';
let walletInitPromise = null;
let walletReady = false;
let walletBooting = false;

// Identity flow state
let idStatus = { registration: null, pending: null, badge: 'none', probe: null };
let verificationId = '';
let verifyProof = null;
let suppressedIssuedAt = '';
let knownAddress = '';
let idBusy = false;
let idError = '';
let pollTimer = null;
let identityPollInFlight = false;
let identityRequestId = 0;
let countdownTimer = null;
let lastAddressInput = '';
let codeInput = '';

// Badge flow state
let badgeBusy = false;
let badgeError = '';

// Admin voting state
let ADMIN_INTENT = URL_PARAMS.has('admin');
let ADMIN_MODE = false;
let adminToken = ADMIN_INTENT ? safeSessionGet(ADMIN_TOKEN_KEY) : null;
let pollState = loadPollStateCache() || seedPollState();
let polls = pollState.polls;
let userSelectedPoll = false;
let selectedPollId = preferredPollId(polls);
let selectedChoiceId = (polls.find((p) => p.id === selectedPollId) || polls[0]).choices[0].id;
let tokenSnap = {
  symbol: 'RATSPEAK',
  decimals: 18,
  rawBalance: 0n,
  displayBalance: '0',
  snapshotBlock: polls[0].snapshotBlock,
  loading: false,
  error: null
};
let casting = false;
let balanceRequestId = 0;
let resultsRequestId = 0;
let resultsState = { pollId: selectedPollId, loading: false, error: null, data: null };
let resultsPollTimer = null;
let resultsPollInFlight = false;
let saveTimer = null;
let saveInFlight = false;
let pendingSave = false;
let editingProposalId = null;

/* ── DOM References ─────────────────────────────────────── */
const $ = (id) => document.getElementById(id);
const els = {
  topbarWrap: document.querySelector('.hm-topbar-wrap'),
  connectBtn: $('connectBtn'),
  newProposalBtn: $('newProposalBtn'),
  adminFlag: $('adminFlag'),
  workbench: $('portalWorkbench'),
  tabIdentityBtn: $('tabIdentityBtn'),
  tabBadgeBtn: $('tabBadgeBtn'),
  tabVotingBtn: $('tabVotingBtn'),
  tabIdentity: $('tabIdentity'),
  tabBadge: $('tabBadge'),
  tabVoting: $('tabVoting'),
  identityChip: $('identityChip'),
  badgeChip: $('badgeChip'),
  votingChip: $('votingChip'),
  identityMain: $('identityMain'),
  badgeMain: $('badgeMain'),
  identityStepsCard: $('identityStepsCard'),
  badgeStepsCard: $('badgeStepsCard'),
  identitySteps: [...document.querySelectorAll('#identityStepper .pt-step')],
  badgeSteps: [...document.querySelectorAll('#badgeStepper .pt-step')],
  walletCard: $('portalWalletCard'),
  walletCardAddress: $('portalWalletAddress'),
  walletCardBadge: $('portalWalletBadge'),
  toast: $('toast'),
  // Admin voting & modals
  ballot: $('ballot'),
  resultsPanel: $('resultsPanel'),
  proposalPanelTitle: $('proposalPanelTitle'),
  proposalPanelCopy: $('proposalPanelCopy'),
  proposalStrip: $('proposalStrip'),
  walletAddress: $('walletAddress'),
  walletStatus: $('walletStatus'),
  tokenSymbol: $('tokenSymbol'),
  eligibilityStatus: $('eligibilityStatus'),
  snapshotBlock: $('snapshotBlock'),
  selectedChoice: $('selectedChoice'),
  castVoteBtn: $('castVoteBtn'),
  connectSideBtn: $('connectSideBtn'),
  adminPanel: $('adminPanel'),
  adminStatus: $('adminStatus'),
  editProposalBtn: $('editProposalBtn'),
  deleteProposalBtn: $('deleteProposalBtn'),
  authModal: $('authModal'),
  authPassword: $('authPassword'),
  authError: $('authError'),
  authCancel: $('authCancel'),
  authSubmit: $('authSubmit'),
  proposalModal: $('proposalModal'),
  proposalModalTitle: $('proposalModalTitle'),
  proposalForm: $('proposalForm'),
  proposalDeckTitleInput: $('proposalDeckTitleInput'),
  proposalTypeInput: $('proposalTypeInput'),
  proposalClosesInput: $('proposalClosesInput'),
  proposalSnapshotInput: $('proposalSnapshotInput'),
  proposalWinnerInput: $('proposalWinnerInput'),
  proposalTitleInput: $('proposalTitleInput'),
  proposalDescriptionInput: $('proposalDescriptionInput'),
  proposalChoicesList: $('proposalChoicesList'),
  addChoiceBtn: $('addChoiceBtn'),
  proposalFormError: $('proposalFormError'),
  proposalCancelBtn: $('proposalCancelBtn'),
  proposalSaveBtn: $('proposalSaveBtn')
};

/* ── Theme-Color Sync & Sticky Topbar ───────────────────── */
const themeMeta = document.querySelector('meta[name="theme-color"]');
if (themeMeta) {
  const syncThemeMeta = () => {
    const dark = document.documentElement.getAttribute('data-theme') !== 'light';
    themeMeta.setAttribute('content', dark ? '#111b2e' : '#fbfcff');
  };
  syncThemeMeta();
  window.setTimeout(syncThemeMeta, 0);
  document.addEventListener('DOMContentLoaded', () => {
    syncThemeMeta();
    window.setTimeout(syncThemeMeta, 0);
  }, { once: true });
  new MutationObserver(syncThemeMeta).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme']
  });
}

if (els.topbarWrap) {
  const syncTopbar = () => els.topbarWrap.classList.toggle('is-scrolled', window.scrollY > 4);
  syncTopbar();
  window.addEventListener('scroll', syncTopbar, { passive: true });
}

/* ── Shared Utilities ───────────────────────────────────── */
function activeAccount() {
  return currentAccount();
}

function safeSessionGet(key) {
  try { return sessionStorage.getItem(key); } catch { return null; }
}

function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

function shortWallet(value) {
  const raw = String(value || '');
  return raw ? `${raw.slice(0, 6)}…${raw.slice(-4)}` : '';
}

function formatDate(value) {
  const parsed = new Date(String(value || ''));
  if (Number.isNaN(parsed.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(parsed);
}

function randomHex(bytes) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return [...buf].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function copyText(text) {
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
}

function toast(message) {
  if (!els.toast) return;
  els.toast.textContent = message;
  els.toast.classList.add('is-open');
  clearTimeout(toast._timer);
  toast._timer = window.setTimeout(() => els.toast.classList.remove('is-open'), 2400);
}

function badgeName(tier) {
  return BADGE_TIERS.find((t) => t.id === tier)?.name || '';
}

function formatCompactTokens(minTokens) {
  const n = Number(minTokens);
  if (n >= 1_000_000_000) return `${n / 1_000_000_000}B+`;
  if (n >= 1_000_000) return `${n / 1_000_000}M+`;
  if (n >= 1_000) return `${n / 1_000}K+`;
  return `${n}+`;
}

function badgeMedal(tier) {
  const safe = normalizeBadge(tier);
  if (safe === 'none') return '';
  return `<span class="pt-medal pt-medal--${safe}" aria-hidden="true"><svg class="pt-medal__mark" focusable="false"><use href="/assets/ratspeak-mark.svg#mark"/></svg></span>`;
}

function icon(name, size = 16) {
  const paths = {
    wallet: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M16 14h.01"/><path d="M2 10h20"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    hash: '<line x1="4" y1="9" x2="20" y2="9"/><line x1="4" y1="15" x2="20" y2="15"/><line x1="10" y1="3" x2="8" y2="21"/><line x1="16" y1="3" x2="14" y2="21"/>',
    shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1 1 0 0 1 1.52 0C14.5 3.8 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
    pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
    radar: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/><path d="m13.2 10.8 4.8-4.8"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.46 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><path d="M12 17h.01"/>',
    unlink: '<path d="m18.84 12.25 1.72-1.71a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="m5.17 11.75-1.72 1.71a5 5 0 0 0 7.07 7.07l1.71-1.71"/><line x1="8" y1="2" x2="8" y2="5"/><line x1="2" y1="8" x2="5" y2="8"/><line x1="16" y1="19" x2="16" y2="22"/><line x1="19" y1="16" x2="22" y2="16"/>'
  };
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" width="${size}" height="${size}">${paths[name] || ''}</svg>`;
}

function setTabChip(el, text, tone = '') {
  if (!el) return;
  if (!text) {
    el.hidden = true;
    el.textContent = '';
    el.className = 'pt-tab-status';
    return;
  }
  el.hidden = false;
  el.className = `pt-tab-status${tone ? ` is-${tone}` : ''}`;
  el.innerHTML = `<span class="pt-dot" aria-hidden="true"></span>${escapeHtml(text)}`;
}

function setStepper(stepEls, states) {
  stepEls.forEach((stepEl, idx) => {
    const state = states[idx] || 'todo';
    stepEl.dataset.state = state;
    const dot = stepEl.querySelector('.pt-step__dot');
    if (dot) dot.innerHTML = state === 'done' ? icon('check', 12) : String(idx + 1);
  });
}

function syncHeaderAndWalletCard() {
  const acc = activeAccount();
  if (els.connectBtn) {
    if (acc) {
      els.connectBtn.disabled = false;
      els.connectBtn.removeAttribute('aria-busy');
      els.connectBtn.classList.add('is-connected');
      els.connectBtn.innerHTML = `<span class="pt-dot pt-dot--good" aria-hidden="true"></span><span>${escapeHtml(shortWallet(acc))}</span>`;
      els.connectBtn.setAttribute('aria-label', `Connected wallet ${acc}. Click to copy address.`);
      els.connectBtn.title = 'Click to copy connected wallet address';
    } else {
      els.connectBtn.disabled = walletBooting;
      if (walletBooting) els.connectBtn.setAttribute('aria-busy', 'true');
      else els.connectBtn.removeAttribute('aria-busy');
      els.connectBtn.classList.remove('is-connected');
      els.connectBtn.innerHTML = `${icon('wallet', 15)}<span>${walletBooting ? 'Loading…' : 'Connect'}</span>`;
      els.connectBtn.setAttribute('aria-label', walletBooting ? 'Loading wallet connector' : 'Connect wallet');
      els.connectBtn.title = 'Connect Base wallet';
    }
  }
  if (els.walletCard) {
    els.walletCard.hidden = !acc;
    if (acc && els.walletCardAddress) els.walletCardAddress.textContent = acc;
    if (els.walletCardBadge) {
      const hasBadge = sharedBadge !== 'none';
      els.walletCardBadge.textContent = hasBadge ? `${badgeName(sharedBadge)} holder` : 'No badge yet';
      els.walletCardBadge.classList.toggle('has-badge', hasBadge);
    }
  }
}

function setSharedBadge(next) {
  const normalized = normalizeBadge(next);
  if (normalized === sharedBadge) {
    syncHeaderAndWalletCard();
    return;
  }
  sharedBadge = normalized;
  idStatus.badge = normalized;
  syncHeaderAndWalletCard();
  renderIdentity();
  renderBadge();
}

function hasPriorWalletSession() {
  try {
    if (localStorage.getItem(VID_STORE_KEY) || localStorage.getItem(REG_STORE_KEY)) return true;

    const wagmiStoreRaw = localStorage.getItem('wagmi.store');
    if (wagmiStoreRaw) {
      try {
        const parsed = JSON.parse(wagmiStoreRaw);
        const state = parsed?.state;
        if (state?.current) return true;
        const conns = state?.connections?.value;
        if (Array.isArray(conns) && conns.length > 0) return true;
      } catch {}
    }

    const wagmiConnected = localStorage.getItem('wagmi.connected');
    if (wagmiConnected && wagmiConnected !== 'false' && wagmiConnected !== 'null') return true;

    const recentConnector = localStorage.getItem('wagmi.recentConnectorId');
    if (recentConnector && recentConnector !== 'null' && recentConnector !== '""') return true;

    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      const val = localStorage.getItem(key);
      if (!val) continue;

      if (key.startsWith('@appkit/') || key.startsWith('@w3m/')) {
        const lowerKey = key.toLowerCase();
        const trimmed = val.trim().replace(/^"|"$/g, '').toLowerCase();
        if (!trimmed || trimmed === 'false' || trimmed === 'null' || trimmed === 'undefined' || trimmed === 'disconnected' || trimmed === '[]' || trimmed === '{}') {
          continue;
        }
        if (lowerKey === '@appkit/connections') {
          try {
            const parsed = JSON.parse(val);
            if (parsed && typeof parsed === 'object' && Object.values(parsed).some((list) => Array.isArray(list) && list.length > 0)) {
              return true;
            }
          } catch {}
        } else if (lowerKey.includes('connection_status')) {
          if (trimmed === 'connected' || trimmed === 'connecting') return true;
        } else if (lowerKey.includes('connected')) {
          return true;
        }
      } else if (key.startsWith('wc@2:client:') && key.endsWith('//session')) {
        try {
          const sessions = JSON.parse(val);
          if (Array.isArray(sessions) && sessions.length > 0) return true;
        } catch {}
      } else if (key.startsWith('-walletlink:') && key.endsWith(':Addresses')) {
        if (val.trim()) return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

function ensureWalletReady() {
  if (walletReady) return Promise.resolve();
  if (!walletInitPromise) {
    walletInitPromise = initWallet()
      .then((state) => {
        walletReady = true;
        return state;
      })
      .catch((err) => {
        walletInitPromise = null;
        throw err;
      });
  }
  return walletInitPromise;
}

function setWalletBooting(next) {
  if (walletBooting === next) return;
  walletBooting = next;
  syncHeaderAndWalletCard();
  if (!activeAccount()) {
    renderIdentity();
    renderBadge();
    if (ADMIN_MODE) renderVoting();
  }
}

async function triggerConnectWallet() {
  if (walletBooting) return;
  const needsLoad = !walletReady;
  if (needsLoad) setWalletBooting(true);
  try {
    if (needsLoad) await ensureWalletReady();
    setWalletBooting(false);
    await connectWallet();
  } catch (err) {
    setWalletBooting(false);
    if (!activeAccount()) {
      stopIdentityPolling();
      stopCountdown();
    }
    console.warn(err);
    toast('Wallet connection failed.');
  }
}

/* ── Tabs & Routing ─────────────────────────────────────── */
function visibleTabEntries() {
  const entries = [
    { key: 'identity', btn: els.tabIdentityBtn },
    { key: 'badge', btn: els.tabBadgeBtn }
  ];
  if (ADMIN_MODE) entries.push({ key: 'voting', btn: els.tabVotingBtn });
  return entries;
}

function selectPortalTab(name, { updateHash = true } = {}) {
  const prevTab = activeTab;
  let target = name;
  if (target === 'voting' && !ADMIN_MODE) target = 'identity';
  if (target !== 'identity' && target !== 'badge' && target !== 'voting') target = 'identity';
  activeTab = target;

  const isVoting = target === 'voting';
  els.workbench.hidden = isVoting;
  els.tabVoting.hidden = !isVoting;
  els.tabIdentity.hidden = target !== 'identity';
  els.tabBadge.hidden = target !== 'badge';
  els.identityStepsCard.hidden = target !== 'identity';
  els.badgeStepsCard.hidden = target !== 'badge';

  const map = {
    identity: els.tabIdentityBtn,
    badge: els.tabBadgeBtn,
    voting: els.tabVotingBtn
  };
  for (const [key, btn] of Object.entries(map)) {
    if (!btn) continue;
    const selected = key === target;
    btn.classList.toggle('is-active', selected);
    btn.setAttribute('aria-selected', String(selected));
    btn.tabIndex = selected ? 0 : -1;
  }

  if (updateHash) {
    try {
      const nextUrl = `${window.location.pathname}${window.location.search}#${target}`;
      window.history.replaceState({}, '', nextUrl);
    } catch {}
  }

  syncCountdown();
  scheduleIdentityPolling();
  scheduleResultsPolling();
  if (prevTab !== target && !document.hidden) {
    if (target === 'identity' && activeAccount() && needsIdentityPolling()) {
      refreshIdentityStatus().catch(() => {});
    } else if (target === 'voting' && ADMIN_MODE) {
      refreshResults({ silent: true }).catch(() => {});
    }
  }
}

/* ── Identity API & State Machine ───────────────────────── */
async function identityApi(body) {
  const resp = await fetch(IDENTITY_API_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || `Request failed (${resp.status})`);
  return data;
}

async function refreshIdentityStatus(options = {}) {
  const acc = activeAccount();
  if (!acc) {
    stopIdentityPolling();
    return;
  }
  if (options.poll && identityPollInFlight) return;
  const reqId = ++identityRequestId;
  identityPollInFlight = true;
  try {
    const resp = await fetch(`${IDENTITY_API_URL}?wallet=${encodeURIComponent(acc)}`, { cache: 'no-store' });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error || 'Registry unavailable');
    if (reqId !== identityRequestId || activeAccount() !== acc) return;

    const next = {
      registration: data.registration || null,
      pending: data.pending || null,
      badge: normalizeBadge(data.badge),
      probe: data.probe || null
    };
    if (next.pending?.status === 'registered') next.pending = null;
    if (idStatus.probe && next.probe && Date.parse(next.probe.checkedAt || 0) < Date.parse(idStatus.probe.checkedAt || 0)) {
      next.probe = idStatus.probe;
    }
    if (next.pending && suppressedIssuedAt && next.pending.codeIssuedAt === suppressedIssuedAt) {
      next.pending = null;
    }
    if (idStatus.pending?.status === 'code_verified' && next.pending && DELIVERY_STATUSES.includes(next.pending.status)) {
      next.pending = { ...next.pending, status: 'code_verified' };
    } else if (idStatus.pending && next.pending && idStatus.pending.codeIssuedAt === next.pending.codeIssuedAt) {
      const localRank = DELIVERY_STATUSES.indexOf(idStatus.pending.status);
      const polledRank = DELIVERY_STATUSES.indexOf(next.pending.status);
      if (localRank !== -1 && polledRank !== -1 && polledRank < localRank) {
        next.pending = { ...next.pending, status: idStatus.pending.status };
      }
    }

    const changed = JSON.stringify(next) !== JSON.stringify(idStatus);
    idStatus = next;
    if (next.badge !== sharedBadge) {
      sharedBadge = next.badge;
      renderBadge();
    }
    if (changed || options.force) {
      syncHeaderAndWalletCard();
      renderIdentity();
    }
  } finally {
    if (reqId === identityRequestId) {
      identityPollInFlight = false;
      scheduleIdentityPolling();
    }
  }
}

function needsIdentityPolling() {
  if (!activeAccount()) return false;
  const probing = idStatus.probe?.status === 'probing'
    && Date.now() - Date.parse(idStatus.probe.checkedAt || 0) < 120_000;
  const pendingActive = Boolean(
    idStatus.pending
    && idStatus.pending.status !== 'registered'
    && !isCodeExpired(idStatus.pending)
  );
  return probing || pendingActive;
}

function stopIdentityPolling() {
  if (pollTimer) {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }
}

function scheduleIdentityPolling() {
  const active = needsIdentityPolling() && !document.hidden && activeTab === 'identity';
  if (active && !pollTimer) {
    pollTimer = window.setInterval(() => {
      if (!needsIdentityPolling() || document.hidden || activeTab !== 'identity') {
        stopIdentityPolling();
        return;
      }
      if (identityPollInFlight) return;
      refreshIdentityStatus({ poll: true }).catch(() => {});
    }, POLL_MS);
  } else if (!active && pollTimer) {
    stopIdentityPolling();
  }
}

function storeVerificationId(acc, vid, lxmfAddress) {
  try {
    localStorage.setItem(VID_STORE_KEY, JSON.stringify({ wallet: acc, verificationId: vid, lxmfAddress, proof: verifyProof }));
  } catch {}
}

function restoreVerificationId(acc) {
  try {
    const parsed = JSON.parse(localStorage.getItem(VID_STORE_KEY));
    if (!parsed || parsed.wallet !== acc) return '';
    knownAddress = String(parsed.lxmfAddress || '');
    verifyProof = parsed.proof || null;
    return String(parsed.verificationId || '');
  } catch {
    return '';
  }
}

function storeRegisteredAddress(acc, lxmfAddress) {
  try {
    localStorage.setItem(REG_STORE_KEY, JSON.stringify({ wallet: acc, lxmfAddress }));
  } catch {}
}

function registeredAddressFor(acc) {
  try {
    const parsed = JSON.parse(localStorage.getItem(REG_STORE_KEY));
    return parsed && parsed.wallet === acc ? String(parsed.lxmfAddress || '') : '';
  } catch {
    return '';
  }
}

function probeFor(draft) {
  const normalized = normalizeLxmfAddress(draft);
  const masked = normalized ? shortLxmfAddress(normalized) : '';
  const p = idStatus.probe;
  if (!p || !masked || p.lxmfAddress !== masked) return {};
  const age = Date.now() - Date.parse(p.checkedAt || 0);
  if (p.status === 'probing') return age < 90_000 ? { probing: true } : { stalled: true };
  if (age > 10 * 60_000) return {};
  if (p.status === 'reachable') return { reachable: true };
  if (p.status === 'unreachable') return { unreachable: true };
  return {};
}

async function withIdBusy(work) {
  if (idBusy) return;
  idBusy = true;
  idError = '';
  renderIdentity();
  try {
    await work();
  } catch (err) {
    console.warn(err);
    idError = err?.message || 'Something went wrong.';
  } finally {
    idBusy = false;
    renderIdentity();
    scheduleIdentityPolling();
    refreshIdentityStatus().catch(() => {});
  }
}

async function probeAddress() {
  const acc = activeAccount();
  const lxmfAddress = normalizeLxmfAddress(els.identityMain.querySelector('#idAddressInput')?.value);
  if (!lxmfAddress) {
    idError = 'Enter a valid 32-character hex LXMF address.';
    return renderIdentity();
  }
  await withIdBusy(async () => {
    const data = await identityApi({ action: 'probe', wallet: acc, lxmfAddress });
    idStatus.probe = data.probe;
    toast('Checking the mesh for your address…');
  });
  scheduleIdentityPolling();
}

async function startVerification() {
  const acc = activeAccount();
  const lxmfAddress = normalizeLxmfAddress(els.identityMain.querySelector('#idAddressInput')?.value);
  if (!lxmfAddress) {
    idError = 'Enter a valid 32-character hex LXMF address.';
    return renderIdentity();
  }
  await withIdBusy(async () => {
    const data = await identityApi({ action: 'start', wallet: acc, lxmfAddress });
    verificationId = data.verificationId || verificationId || restoreVerificationId(acc);
    knownAddress = lxmfAddress;
    suppressedIssuedAt = '';
    if (data.verificationId) verifyProof = null;
    if (verificationId) storeVerificationId(acc, verificationId, lxmfAddress);
    idStatus.pending = data.pending;
    toast(data.verificationId
      ? 'Verification code queued for the mesh.'
      : 'You already have an active code. Enter it below or resend.');
  });
}

async function verifyCode() {
  const acc = activeAccount();
  const code = normalizeCode(readCodeBoxes());
  if (!isCodeShaped(code)) {
    idError = `Codes are ${CODE_LENGTH} letters and numbers.`;
    return renderIdentity();
  }
  await withIdBusy(async () => {
    const data = await identityApi({ action: 'verify', wallet: acc, verificationId, code });
    idStatus.pending = data.pending;
    verifyProof = data.proof || null;
    storeVerificationId(acc, verificationId, knownAddress);
    codeInput = '';
    toast('Code verified. One signature to go.');
  });
}

async function signAndPair() {
  const acc = activeAccount();
  await withIdBusy(async () => {
    const fullAddress = knownAddress;
    if (!fullAddress) throw new Error('This browser no longer has the address on file. Start over.');
    const message = canonicalRegistrationMessage({
      wallet: acc,
      lxmfAddress: fullAddress,
      verificationId,
      issuedAt: Date.now()
    });
    const signature = await signTypedData({
      domain: REGISTRY_DOMAIN,
      types: REGISTRATION_TYPES,
      primaryType: 'Registration',
      message
    });
    const data = await identityApi({
      action: 'register',
      message: serializableMessage(message),
      signature,
      proof: verifyProof
    });
    idStatus.registration = data.registration;
    idStatus.pending = null;
    verificationId = '';
    verifyProof = null;
    stopIdentityPolling();
    stopCountdown();
    storeRegisteredAddress(acc, fullAddress);
    toast('Wallet paired.');
  });
}

async function resendCode() {
  const acc = activeAccount();
  await withIdBusy(async () => {
    const data = await identityApi({ action: 'resend', wallet: acc, verificationId });
    idStatus.pending = data.pending;
    codeInput = '';
    toast('New code queued.');
  });
}

async function cancelVerification() {
  const acc = activeAccount();
  stopIdentityPolling();
  stopCountdown();
  await withIdBusy(async () => {
    await identityApi({ action: 'cancel', wallet: acc });
    suppressedIssuedAt = idStatus.pending?.codeIssuedAt || '';
    idStatus.pending = null;
    verificationId = '';
    verifyProof = null;
    stopIdentityPolling();
    stopCountdown();
    try { localStorage.removeItem(VID_STORE_KEY); } catch {}
    toast('Verification cancelled.');
  });
}

async function unlinkIdentity() {
  const acc = activeAccount();
  if (!window.confirm('Unlink this Ratspeak address from your wallet? You can pair again anytime.')) return;
  await withIdBusy(async () => {
    const message = canonicalUnlinkMessage({
      wallet: acc,
      nonce: randomHex(16),
      issuedAt: Date.now()
    });
    const signature = await signTypedData({
      domain: REGISTRY_DOMAIN,
      types: UNLINK_TYPES,
      primaryType: 'Unlink',
      message
    });
    await identityApi({ action: 'unlink', message: serializableMessage(message), signature });
    idStatus.registration = null;
    stopIdentityPolling();
    stopCountdown();
    toast('Identity unlinked.');
  });
}

function currentIdentityView(acc) {
  if (!acc) return 'welcome';
  if (idStatus.registration) return 'done';
  const pending = idStatus.pending;
  if (!pending) return 'enter';
  if (isCodeExpired(pending)) return 'expired';
  if (pending.status === 'code_verified') return 'sign';
  if (pending.status === 'unreachable' || pending.status === 'undelivered') return 'unreachable';
  return 'code';
}

const IDENTITY_STEPS = {
  welcome: ['active', 'todo', 'todo', 'todo'],
  enter: ['done', 'active', 'todo', 'todo'],
  code: ['done', 'done', 'active', 'todo'],
  unreachable: ['done', 'done', 'active', 'todo'],
  expired: ['done', 'done', 'active', 'todo'],
  sign: ['done', 'done', 'done', 'active'],
  done: ['done', 'done', 'done', 'done']
};

function stopCountdown() {
  if (countdownTimer) {
    window.clearInterval(countdownTimer);
    countdownTimer = null;
  }
}

function updateCountdownText() {
  const span = els.identityMain.querySelector('#idCodeCountdown');
  if (!span || !idStatus.pending) {
    stopCountdown();
    return false;
  }
  const left = Date.parse(String(idStatus.pending.codeIssuedAt || '')) + CODE_TTL_MS - Date.now();
  if (!Number.isFinite(left) || left <= 0) {
    stopCountdown();
    renderIdentity();
    scheduleIdentityPolling();
    return false;
  }
  const minutes = Math.floor(left / 60000);
  const seconds = Math.floor((left % 60000) / 1000);
  span.textContent = `Code expires in ${minutes}:${String(seconds).padStart(2, '0')}.`;
  return true;
}

function syncCountdown() {
  stopCountdown();
  const acc = activeAccount();
  const view = currentIdentityView(acc);
  if (view !== 'code' || !isDeliveryComplete(idStatus.pending?.status)) return;
  if (document.hidden || activeTab !== 'identity') return;
  if (!updateCountdownText()) return;
  countdownTimer = window.setInterval(updateCountdownText, 1000);
}

function renderFlowCard({ title, desc, body }) {
  return `
    <section class="pt-card">
      <div class="pt-card__head">
        <h2>${title}</h2>
        <p>${desc}</p>
      </div>
      <div class="pt-card__body">${body}</div>
    </section>
  `;
}

function renderErrorBanner(msg) {
  if (!msg) return '';
  return `<div class="pt-banner pt-banner--error">${icon('x', 16)}<div>${escapeHtml(msg)}</div></div>`;
}

function renderDeliveryTimeline(pending) {
  const failed = pending.status === 'unreachable' || pending.status === 'undelivered';
  const stages = [
    { key: 'queued', label: 'Queued' },
    {
      key: 'resolving',
      label: 'Finding your device',
      sub: pending.status === 'unreachable' ? 'No route found by the verification node yet.' : ''
    },
    {
      key: 'sending',
      label: 'Sending over the mesh',
      sub: pending.status === 'undelivered' ? 'Sent, but no delivery confirmation came back.' : ''
    },
    {
      key: 'arrived',
      label: pending.status === 'propagated' ? 'Relayed over mesh' : 'Delivered',
      sub: pending.status === 'propagated' ? 'Delivery to your device is not confirmed yet.' : ''
    }
  ];
  const order = ['queued', 'resolving', 'sending', 'delivered', 'propagated'];
  const pos = Math.max(0, order.indexOf(pending.status));
  const arrivedIndex = 3;
  const currentIndex = pending.status === 'unreachable' ? 1
    : pending.status === 'undelivered' ? 2
    : pending.status === 'delivered' || pending.status === 'propagated' ? arrivedIndex
    : Math.min(pos, 2);

  return `<div class="pt-timeline">${stages.map((stage, idx) => {
    const done = idx < currentIndex || (idx === arrivedIndex && currentIndex === arrivedIndex);
    const wait = idx === currentIndex && currentIndex < arrivedIndex && !failed;
    const dot = failed && idx === currentIndex
      ? `<span class="pt-tl-dot is-fail">${icon('x', 11)}</span>`
      : done
        ? `<span class="pt-tl-dot is-done">${icon('check', 11)}</span>`
        : wait
          ? `<span class="pt-tl-dot is-wait">${icon('clock', 11)}</span>`
          : '<span class="pt-tl-dot"></span>';
    const line = idx < stages.length - 1 ? `<span class="pt-tl-line${done ? ' is-done' : ''}" aria-hidden="true"></span>` : '';
    return `
      <div class="pt-tl-row">
        <div class="pt-tl-rail">${dot}${line}</div>
        <div class="pt-tl-copy">
          <div class="pt-tl-label">${stage.label}</div>
          ${stage.sub ? `<div class="pt-tl-sub">${stage.sub}</div>` : ''}
        </div>
      </div>`;
  }).join('')}</div>`;
}

function renderCodeBoxes() {
  const parts = [];
  for (let i = 0; i < CODE_LENGTH; i++) {
    if (i === 3) parts.push('<span class="pt-code-sep" aria-hidden="true"></span>');
    parts.push(`<input data-code-box class="pt-code-box" type="text" inputmode="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="1" value="${escapeHtml(codeInput[i] || '')}" aria-label="Code character ${i + 1}">`);
  }
  return parts.join('');
}

function readCodeBoxes() {
  return [...els.identityMain.querySelectorAll('[data-code-box]')].map((box) => box.value || '').join('');
}

function renderIdentity() {
  const acc = activeAccount();
  const view = currentIdentityView(acc);
  const busyAttr = idBusy ? 'disabled' : '';

  setStepper(els.identitySteps, IDENTITY_STEPS[view] || IDENTITY_STEPS.welcome);
  if (view === 'done') setTabChip(els.identityChip, 'Paired', 'good');
  else if (view === 'welcome' || view === 'enter') setTabChip(els.identityChip, '');
  else setTabChip(els.identityChip, 'In progress', 'warn');

  let html = '';
  if (view === 'welcome') {
    html = renderFlowCard({
      title: 'Pair your wallet',
      desc: 'Pair your Base wallet with your Ratspeak address off-chain. Optional; Ratspeak never requires a wallet.',
      body: `
        <div class="pt-actions">
          <button class="pt-btn" type="button" data-id-action="connect" ${walletBooting ? 'disabled' : ''}>${icon('wallet', 16)}${walletBooting ? 'Connecting…' : 'Connect wallet'}</button>
        </div>
        ${renderErrorBanner(idError)}`
    });
  } else if (view === 'enter') {
    const p = probeFor(lastAddressInput);
    const reachBanner = p.reachable
      ? `<div class="pt-banner pt-banner--good">${icon('check', 16)}<div><strong>Path found.</strong> The verification node found a route to your address. Send the code when ready.</div></div>`
      : p.unreachable
        ? `<div class="pt-banner pt-banner--warn">${icon('alert', 16)}<div><strong>Not reachable right now.</strong> Open Ratspeak Core, connect to an official server (such as Ruby or Emerald), tap Announce, then check again.</div></div>`
        : p.probing
          ? `<div class="pt-banner">${icon('clock', 16)}<div><strong>Checking the mesh&hellip;</strong> Asking for a path to your address. This usually takes a few seconds.</div></div>`
          : '';
    const primary = p.reachable
      ? `<button class="pt-btn" type="button" data-id-action="start" ${busyAttr}>${icon('send', 16)}Send code</button>`
      : `<button class="pt-btn" type="button" data-id-action="probe" ${p.probing || idBusy ? 'disabled' : ''}>${icon('radar', 16)}${p.unreachable ? 'Check again' : 'Check reachability'}</button>`;
    const escapeHatch = (p.unreachable || p.stalled)
      ? `<button class="pt-btn-sec" type="button" data-id-action="start" ${busyAttr}>Send code anyway</button>`
      : '';
    html = renderFlowCard({
      title: 'Enter your Ratspeak address',
      desc: 'Connect to an official server (such as Ruby or Emerald) in Ratspeak Core so our verification node can reach you.',
      body: `
        <div class="pt-field">
          <label class="pt-field-label" for="idAddressInput">Your LXMF address</label>
          <div class="pt-input-wrap">
            ${icon('hash', 16)}
            <input id="idAddressInput" type="text" inputmode="text" autocomplete="off" spellcheck="false" maxlength="64" placeholder="32 hex characters" value="${escapeHtml(lastAddressInput)}">
          </div>
          <p class="pt-field-help">In Ratspeak Core: <strong>Identity &rarr; Share address</strong> to copy your LXMF address.</p>
        </div>
        ${reachBanner}
        <div class="pt-actions">
          ${primary}
          ${escapeHatch}
        </div>
        <div class="pt-banner">${icon('shield', 16)}<div>Only trust verification codes received from <code class="pt-mono">${escapeHtml(PORTAL_SENDER_HASH)}</code>.</div></div>
        ${renderErrorBanner(idError)}`
    });
  } else if (view === 'code') {
    const pending = idStatus.pending;
    html = renderFlowCard({
      title: 'Check your Ratspeak inbox',
      desc: `We&rsquo;re sending a one-time code to <code class="pt-mono">${escapeHtml(pending.lxmfAddress)}</code>. Mesh delivery can take a moment.`,
      body: `
        <div class="pt-field">
          <span class="pt-field-label">Delivery</span>
          ${renderDeliveryTimeline(pending)}
        </div>
        <div class="pt-divider"></div>
        <div class="pt-field">
          <span class="pt-field-label">Verification code</span>
          <div class="pt-code-boxes">${renderCodeBoxes()}</div>
        </div>
        <div class="pt-actions">
          <button class="pt-btn" type="button" data-id-action="verify" ${canEnterCode(pending.status) && !idBusy ? '' : 'disabled'}>${icon('check', 16)}Verify code</button>
          <button class="pt-btn-sec" type="button" data-id-action="resend" ${canResend(pending) && !idBusy ? '' : 'disabled'}>${icon('refresh', 15)}Resend</button>
          <button class="pt-btn-sec" type="button" data-id-action="cancel" ${busyAttr}>Cancel</button>
        </div>
        <p class="pt-countdown"><span id="idCodeCountdown"></span>${pending.status === 'propagated' ? ' A mesh relay accepted the code; delivery to your device is not confirmed yet. If it does not arrive, reconnect and resend.' : ''}</p>
        ${renderErrorBanner(idError)}`
    });
  } else if (view === 'unreachable') {
    const pending = idStatus.pending;
    const undelivered = pending.status === 'undelivered';
    html = renderFlowCard({
      title: undelivered ? 'Delivery wasn&rsquo;t confirmed' : 'We couldn&rsquo;t reach your address',
      desc: undelivered
        ? `<code class="pt-mono">${escapeHtml(pending.lxmfAddress)}</code> was found on the mesh, but delivery wasn&rsquo;t confirmed.`
        : `<code class="pt-mono">${escapeHtml(pending.lxmfAddress)}</code> could not be reached by the verification node.`,
      body: `
        ${renderDeliveryTimeline(pending)}
        <div class="pt-banner pt-banner--warn">${icon('alert', 16)}<div>${
          undelivered
            ? '<strong>Almost there.</strong> Keep Ratspeak and Ratspeak Core running, stay connected to Ruby or Emerald, then resend the code.'
            : '<strong>Still unreachable.</strong> Open Ratspeak Core, connect to an official server (Ruby or Emerald), tap Announce, then resend.'
        }</div></div>
        <div class="pt-actions">
          <button class="pt-btn" type="button" data-id-action="resend" ${canResend(pending) && !idBusy ? '' : 'disabled'}>${icon('refresh', 15)}Resend code</button>
          <button class="pt-btn-sec" type="button" data-id-action="cancel" ${busyAttr}>Start over</button>
        </div>
        ${renderErrorBanner(idError)}`
    });
  } else if (view === 'expired') {
    html = renderFlowCard({
      title: 'That code has expired',
      desc: 'Verification codes remain valid for 15 minutes.',
      body: `
        <div class="pt-banner pt-banner--error">${icon('x', 16)}<div><strong>Expired.</strong> Start over to request a fresh code; your address stays filled in.</div></div>
        <div class="pt-actions">
          <button class="pt-btn" type="button" data-id-action="restart" ${busyAttr}>${icon('refresh', 15)}Start over</button>
        </div>
        ${renderErrorBanner(idError)}`
    });
  } else if (view === 'sign') {
    html = renderFlowCard({
      title: 'Confirm with your wallet',
      desc: 'Sign a gas-free message to save this pairing. Stored encrypted off-chain; no blockchain transaction, unlinkable anytime.',
      body: `
        <dl class="pt-kv">
          <div><dt>Wallet</dt><dd class="pt-mono">${escapeHtml(acc || '')}</dd></div>
          <div><dt>LXMF address</dt><dd class="pt-mono">${escapeHtml(knownAddress || idStatus.pending.lxmfAddress)}</dd></div>
          <div><dt>Code</dt><dd><span class="pt-kv-good">${icon('check', 14)}Verified</span></dd></div>
          <div><dt>Signature</dt><dd>Gas-free · Off-chain</dd></div>
        </dl>
        <div class="pt-actions">
          <button class="pt-btn" type="button" data-id-action="sign" ${busyAttr}>${icon('pen', 16)}${idBusy ? 'Waiting for signature…' : 'Sign &amp; pair'}</button>
          <button class="pt-btn-sec" type="button" data-id-action="cancel" ${busyAttr}>Cancel</button>
        </div>
        ${renderErrorBanner(idError)}`
    });
  } else if (view === 'done') {
    const reg = idStatus.registration;
    const fullAddress = registeredAddressFor(acc);
    const tier = sharedBadge !== 'none' ? sharedBadge : normalizeBadge(idStatus.badge);
    html = renderFlowCard({
      title: 'Wallet paired',
      desc: 'Your Base wallet is privately linked to your Ratspeak address.',
      body: `
        <div class="pt-reg">
          ${tier !== 'none' ? badgeMedal(tier) : ''}
          <div class="pt-reg__main">
            <div class="pt-reg__addr">${escapeHtml(fullAddress || reg.lxmfAddress)}</div>
            <div class="pt-reg__sub">${tier !== 'none' ? `${escapeHtml(badgeName(tier))} holder &middot; ` : ''}Paired with ${escapeHtml(shortWallet(reg.wallet))}${reg.registeredAt ? ` &middot; ${escapeHtml(formatDate(reg.registeredAt))}` : ''}</div>
          </div>
          <span class="pt-reg__status">${icon('check', 14)}Verified</span>
        </div>
        <div class="pt-actions">
          ${fullAddress ? `<button class="pt-btn-sec" type="button" data-id-action="copy-address">${icon('copy', 15)}Copy address</button>` : ''}
          <button class="pt-btn-danger-ghost" type="button" data-id-action="unlink" ${busyAttr}>${icon('unlink', 15)}Unlink identity</button>
        </div>
        <p class="pt-field-help">Stored privately and never published on-chain, though you should only pair a wallet and Ratspeak identity you are comfortable associating.</p>
        ${renderErrorBanner(idError)}`
    });
  }

  els.identityMain.innerHTML = html;
  syncCountdown();
}

/* ── Badge Tab ──────────────────────────────────────────── */
async function claimBadge() {
  const acc = activeAccount();
  if (badgeBusy || !acc) return;
  badgeBusy = true;
  badgeError = '';
  renderBadge();
  try {
    const message = canonicalBadgeClaimMessage({
      wallet: acc,
      nonce: randomHex(16),
      issuedAt: Date.now()
    });
    const signature = await signTypedData({
      domain: REGISTRY_DOMAIN,
      types: BADGE_CLAIM_TYPES,
      primaryType: 'BadgeClaim',
      message
    });
    const resp = await fetch(IDENTITY_API_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'claim_badge', message: serializableMessage(message), signature })
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error || `Claim failed (${resp.status})`);
    const earned = normalizeBadge(data.badge);
    setSharedBadge(earned);
    toast(earned !== 'none' ? `${badgeName(earned)} badge claimed.` : 'Holdings checked.');
  } catch (err) {
    console.warn(err);
    badgeError = err?.message || 'Claim failed.';
  } finally {
    badgeBusy = false;
    renderBadge();
  }
}

function renderBadge() {
  const acc = activeAccount();
  const earned = sharedBadge !== 'none';

  setStepper(
    els.badgeSteps,
    !acc ? ['active', 'todo', 'todo'] : earned ? ['done', 'done', 'done'] : ['done', 'active', 'todo']
  );
  setTabChip(els.badgeChip, earned ? badgeName(sharedBadge) : '', earned ? 'good' : '');

  const grid = `<div class="pt-badges" aria-label="Holder badge tiers">${BADGE_TIERS.map((t) => {
    const isEarned = t.id === sharedBadge;
    return `
      <div class="pt-badge${isEarned ? ' is-earned' : ''}">
        ${badgeMedal(t.id)}
        <span class="pt-badge__name">${escapeHtml(t.name)}</span>
        <span class="pt-badge__min">${formatCompactTokens(t.minTokens)}</span>
        ${isEarned ? '<span class="pt-badge__earned">Earned</span>' : ''}
      </div>`;
  }).join('')}</div>`;

  const action = acc
    ? `<button class="pt-btn" type="button" data-badge-action="claim" ${badgeBusy ? 'disabled' : ''}>${icon('pen', 16)}${badgeBusy ? 'Waiting for signature…' : earned ? 'Re-check holdings' : 'Claim badge'}</button>`
    : `<button class="pt-btn" type="button" data-badge-action="connect" ${walletBooting ? 'disabled' : ''}>${icon('wallet', 16)}${walletBooting ? 'Connecting…' : 'Connect wallet'}</button>`;

  els.badgeMain.innerHTML = renderFlowCard({
    title: earned ? `${escapeHtml(badgeName(sharedBadge))} holder` : 'Claim your badge',
    desc: 'Sign a gas-free message to check your $RATSPEAK holdings on Base and claim your tier. Tiers only move up, so you keep the highest badge you earn.',
    body: `
      ${grid}
      <div class="pt-actions">${action}</div>
      ${renderErrorBanner(badgeError)}`
  });
}

/* ── Admin-Only Voting Module (?admin) ──────────────────── */
function seedPollState() {
  return normalizePollState({ version: 1, polls: SHARED_DEFAULT_POLLS });
}

function loadPollStateCache() {
  try {
    return normalizePollState(JSON.parse(localStorage.getItem(POLL_STORE_KEY)));
  } catch {
    return null;
  }
}

function writePollStateCache() {
  try { localStorage.setItem(POLL_STORE_KEY, JSON.stringify(pollState)); } catch {}
}

function preferredPollId(list) {
  return (list.find((p) => !isPollClosed(p)) || list[0]).id;
}

function selectedPoll() {
  return polls.find((p) => p.id === selectedPollId) || polls[0];
}

function selectedChoice() {
  const poll = selectedPoll();
  return poll.choices.find((c) => c.id === selectedChoiceId) || poll.choices[0];
}

function ensurePollSelection() {
  if (!polls.length) {
    pollState = seedPollState();
    polls = pollState.polls;
  }
  if (!userSelectedPoll) selectedPollId = preferredPollId(polls);
  let poll = polls.find((p) => p.id === selectedPollId);
  if (!poll) {
    poll = polls[0];
    selectedPollId = poll.id;
  }
  if (!poll.choices.some((c) => c.id === selectedChoiceId)) {
    selectedChoiceId = poll.choices[0].id;
  }
}

function formatCloseTime(value) {
  const normalized = normalizeCloseTime(value);
  if (!normalized) return 'No close time';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
    timeZone: 'UTC', timeZoneName: 'short'
  }).format(new Date(normalized));
}

function closeTimeToInput(value) {
  const normalized = normalizeCloseTime(value);
  return normalized ? normalized.slice(0, 16) : '';
}

function inputToCloseTime(value) {
  const raw = String(value || '').trim();
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw) ? `${raw}:00Z` : '';
}

function formatBlock(n) {
  return `Base #${new Intl.NumberFormat('en-US').format(Number(n || 0))}`;
}

function hasSnapshotEligibility() {
  return isEligibleBalance(tokenSnap.rawBalance, tokenSnap.decimals);
}

function resetSnapshotBalance() {
  balanceRequestId += 1;
  tokenSnap = {
    ...tokenSnap,
    rawBalance: 0n,
    displayBalance: '0',
    snapshotBlock: selectedPoll().snapshotBlock,
    loading: false,
    error: null
  };
}

function applyAdminMode() {
  document.body.classList.toggle('public-mode', !ADMIN_MODE);
  if (els.newProposalBtn) els.newProposalBtn.hidden = !ADMIN_MODE;
  if (els.tabVotingBtn) els.tabVotingBtn.hidden = !ADMIN_MODE;
  if (els.adminFlag) els.adminFlag.hidden = !ADMIN_MODE;
  if (els.adminPanel) els.adminPanel.hidden = !ADMIN_MODE;
  if (!ADMIN_MODE && activeTab === 'voting') selectPortalTab('identity');
  scheduleResultsPolling();
}

function renderVoting() {
  if (!ADMIN_MODE) return;
  ensurePollSelection();
  const poll = selectedPoll();
  const choice = selectedChoice();
  const closed = isPollClosed(poll);
  const winner = pollWinnerChoice(poll);
  const acc = activeAccount();
  const liveCount = polls.filter((p) => !isPollClosed(p)).length;

  setTabChip(els.votingChip, liveCount ? `${liveCount} open` : '', liveCount ? 'good' : '');
  els.proposalPanelTitle.textContent = liveCount ? 'Open proposals' : 'Past proposals';
  els.proposalPanelCopy.textContent = liveCount
    ? (liveCount === 1 ? 'One proposal is open for voting.' : `${liveCount} proposals are open for voting.`)
    : 'Voting has ended on all proposals.';

  els.proposalStrip.innerHTML = polls.map((p) => `
    <button class="pt-proposal-item${p.id === selectedPollId ? ' is-active' : ''}" type="button" data-poll="${escapeHtml(p.id)}">
      <strong>${escapeHtml(p.deckTitle)}</strong>
      <div class="pt-proposal-item__meta">
        <span>${isPollClosed(p) ? 'Finished' : 'Live'}</span>
        <span>${escapeHtml(p.type)}</span>
        <span>${formatBlock(p.snapshotBlock)}</span>
        <span>${escapeHtml(formatCloseTime(p.closes))}</span>
      </div>
    </button>
  `).join('');

  els.ballot.innerHTML = `
    <div class="pt-card__head">
      <h2>${escapeHtml(poll.title)}</h2>
      <p>${escapeHtml(poll.description)}</p>
    </div>
    <div class="pt-choices">
      ${poll.choices.map((c) => {
        const isWin = Boolean(winner && c.id === winner.id);
        const sel = closed ? isWin : c.id === selectedChoiceId;
        return `
          <button class="pt-choice${sel ? ' is-selected' : ''}${isWin ? ' is-winner' : ''}" type="button" data-choice="${escapeHtml(c.id)}" ${closed ? 'disabled' : ''}>
            <strong>${escapeHtml(c.name)}</strong>
            ${c.detail ? `<span>${escapeHtml(c.detail)}</span>` : ''}
          </button>`;
      }).join('')}
    </div>
  `;

  const isCurrent = resultsState.pollId === poll.id;
  const data = isCurrent ? resultsState.data : null;
  let resultsBody = '<p class="pt-side-copy">No votes have been recorded yet.</p>';
  if (isCurrent && resultsState.error && !data) {
    resultsBody = winner
      ? `<p class="pt-side-copy"><strong>${escapeHtml(winner.name)} won.</strong> Ended ${escapeHtml(formatCloseTime(poll.closes))}.</p>`
      : `<p class="pt-side-copy">${closed ? 'Final' : 'Current'} results are unavailable right now.</p>`;
  } else if (isCurrent && resultsState.loading && !data) {
    resultsBody = '<p class="pt-side-copy">Loading results…</p>';
  } else if (data && data.voterCount > 0) {
    resultsBody = `<div class="pt-results">${data.choices.map((c) => {
      const pct = Math.max(0, Math.min(100, Number(c.percent || 0)));
      const isWin = Boolean(winner && c.choiceId === winner.id);
      return `
        <div class="pt-result${isWin ? ' is-winner' : ''}">
          <div class="pt-result__top">
            <strong>${escapeHtml(c.name)}</strong>
            <span>${c.voters === 1 ? '1 vote' : `${c.voters} votes`} · ${pct.toFixed(pct >= 10 ? 1 : 2)}%</span>
          </div>
          <div class="pt-result__track" style="--pct:${pct}%"><div class="pt-result__fill"></div></div>
        </div>`;
    }).join('')}</div>`;
  } else if (winner) {
    resultsBody = `<p class="pt-side-copy"><strong>${escapeHtml(winner.name)} won.</strong> Ended ${escapeHtml(formatCloseTime(poll.closes))}.</p>`;
  }

  els.resultsPanel.innerHTML = `
    <div class="pt-card__head"><h2>${closed ? 'Final results' : 'Current results'}</h2></div>
    ${resultsBody}
  `;

  els.walletAddress.textContent = acc ? shortWallet(acc) : 'Not connected';
  els.tokenSymbol.textContent = tokenSnap.symbol || 'RATSPEAK';
  els.snapshotBlock.textContent = formatBlock(poll.snapshotBlock);
  els.selectedChoice.textContent = closed && winner ? `${winner.name} won` : (choice ? choice.name : 'Pick an option');
  els.eligibilityStatus.textContent = !acc ? '—' : tokenSnap.loading ? 'Checking…' : tokenSnap.error ? 'Unavailable' : hasSnapshotEligibility() ? 'Eligible' : 'Ineligible';
  els.castVoteBtn.hidden = closed || !acc;
  els.connectSideBtn.hidden = closed || Boolean(acc);
  els.connectSideBtn.disabled = walletBooting;
  els.connectSideBtn.textContent = walletBooting ? 'Connecting…' : 'Connect wallet';
  els.castVoteBtn.disabled = casting || tokenSnap.loading || !acc || !selectedChoiceId || !hasSnapshotEligibility() || closed;
  els.castVoteBtn.textContent = casting ? 'Waiting for signature…' : tokenSnap.loading ? 'Reading snapshot…' : !hasSnapshotEligibility() ? 'Not eligible' : 'Sign vote';
  els.walletStatus.textContent = closed
    ? (winner ? `Voting ended ${formatCloseTime(poll.closes)}. ${winner.name} won.` : `Voting ended ${formatCloseTime(poll.closes)}.`)
    : !acc
      ? `Connect a wallet to check eligibility at ${formatBlock(poll.snapshotBlock)}.`
      : tokenSnap.loading
        ? `Checking eligibility at ${formatBlock(poll.snapshotBlock)}…`
        : tokenSnap.error
          ? 'Eligibility check failed. Try again later.'
          : hasSnapshotEligibility()
            ? `Eligible at ${formatBlock(poll.snapshotBlock)}. One vote per eligible wallet.`
            : `Ineligible at ${formatBlock(poll.snapshotBlock)} (requires at least 1 ${tokenSnap.symbol}).`;
}

async function hydratePollsFromApi() {
  try {
    const resp = await fetch(PROPOSAL_API_URL, { cache: 'no-store' });
    if (!resp.ok) throw new Error(`http ${resp.status}`);
    const data = await resp.json();
    pollState = normalizePollState(data);
    polls = pollState.polls;
    writePollStateCache();
    ensurePollSelection();
    renderVoting();
    refreshResults().catch(() => {});
  } catch {
    if (ADMIN_MODE) toast('Proposal API unavailable; showing cached proposals.');
  }
}

async function refreshSnapshotBalance() {
  const acc = activeAccount();
  if (!acc || !ADMIN_MODE) return;
  const poll = selectedPoll();
  const reqId = ++balanceRequestId;
  tokenSnap = { ...tokenSnap, snapshotBlock: poll.snapshotBlock, loading: true, error: null };
  renderVoting();
  try {
    const url = new URL(SNAPSHOT_API_URL, window.location.href);
    url.searchParams.set('pollId', poll.id);
    url.searchParams.set('address', acc);
    const resp = await fetch(url, { cache: 'no-store' });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.snapshot) throw new Error(data.error || 'Snapshot read failed');
    if (reqId !== balanceRequestId || poll.id !== selectedPoll().id) return;
    let raw = 0n;
    try { raw = BigInt(String(data.snapshot.rawBalance || '0')); if (raw < 0n) raw = 0n; } catch { raw = 0n; }
    tokenSnap = {
      decimals: Number.isInteger(data.snapshot.tokenDecimals) ? data.snapshot.tokenDecimals : 18,
      symbol: data.snapshot.tokenSymbol || 'RATSPEAK',
      rawBalance: raw,
      displayBalance: data.snapshot.displayBalance || '0',
      snapshotBlock: data.snapshot.snapshotBlock || poll.snapshotBlock,
      loading: false,
      error: null
    };
    renderVoting();
  } catch (err) {
    if (reqId !== balanceRequestId || poll.id !== selectedPoll().id) return;
    tokenSnap = { ...tokenSnap, rawBalance: 0n, displayBalance: '0', loading: false, error: err?.message || 'Snapshot read failed' };
    renderVoting();
  }
}

function stopResultsPolling() {
  if (resultsPollTimer) {
    window.clearInterval(resultsPollTimer);
    resultsPollTimer = null;
  }
}

function scheduleResultsPolling() {
  const active = ADMIN_MODE && activeTab === 'voting' && !document.hidden;
  if (active && !resultsPollTimer) {
    resultsPollTimer = window.setInterval(() => {
      if (!ADMIN_MODE || activeTab !== 'voting' || document.hidden) {
        stopResultsPolling();
        return;
      }
      if (resultsPollInFlight) return;
      refreshResults({ silent: true, poll: true }).catch(() => {});
    }, RESULTS_POLL_MS);
  } else if (!active && resultsPollTimer) {
    stopResultsPolling();
  }
}

async function refreshResults(options = {}) {
  if (!ADMIN_MODE) return;
  if (options.poll && resultsPollInFlight) return;
  const poll = selectedPoll();
  const reqId = ++resultsRequestId;
  resultsPollInFlight = true;
  const keep = resultsState.pollId === poll.id ? resultsState.data : null;
  resultsState = { pollId: poll.id, loading: true, error: null, data: keep };
  if (!options.silent) renderVoting();
  try {
    const resp = await fetch(`${VOTE_API_URL}?pollId=${encodeURIComponent(poll.id)}`, { cache: 'no-store' });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error || 'Results unavailable');
    if (reqId !== resultsRequestId || selectedPoll().id !== poll.id) return;
    resultsState = { pollId: poll.id, loading: false, error: null, data: data.results || null };
    renderVoting();
  } catch (err) {
    if (reqId !== resultsRequestId || selectedPoll().id !== poll.id) return;
    resultsState = { pollId: poll.id, loading: false, error: err?.message || 'Results unavailable', data: keep };
    renderVoting();
  } finally {
    if (reqId === resultsRequestId) resultsPollInFlight = false;
  }
}

async function signSnapshotVote() {
  if (!activeAccount()) await triggerConnectWallet();
  const acc = activeAccount();
  if (!acc) return;
  await refreshSnapshotBalance();
  if (!hasSnapshotEligibility()) { toast('This wallet is not eligible at the snapshot block.'); return; }
  const poll = selectedPoll();
  const choice = selectedChoice();
  if (isPollClosed(poll)) { toast('This poll is closed.'); return; }

  const message = {
    kind: VOTE_KIND,
    pollId: poll.id,
    choiceId: choice.id,
    voter: acc,
    tokenContract: RATSPEAK_TOKEN_ADDRESS,
    snapshotBlock: BigInt(poll.snapshotBlock),
    strategy: VOTE_STRATEGY,
    nonce: randomHex(16),
    createdAt: BigInt(Date.now())
  };
  casting = true;
  renderVoting();
  try {
    const signature = await signTypedData({
      domain: VOTE_DOMAIN,
      types: VOTE_TYPES,
      primaryType: 'Vote',
      message
    });
    const resp = await fetch(VOTE_API_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: serializableVoteMessage(message), signature })
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error || `Vote failed (${resp.status})`);
    if (data.results) resultsState = { pollId: poll.id, loading: false, error: null, data: data.results };
    else await refreshResults({ silent: true });
    toast(data.ignored ? 'A newer signed vote is already recorded.' : 'Vote signed and recorded.');
  } catch (err) {
    console.warn(err);
    toast(err?.message || 'Vote signature was not recorded.');
  } finally {
    casting = false;
    renderVoting();
  }
}

function scheduleProposalSave() {
  if (saveInFlight) { pendingSave = true; return; }
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(flushProposalSave, 250);
}

function flushProposalSave() {
  saveTimer = null;
  if (saveInFlight || !ADMIN_MODE || !adminToken) return;
  saveInFlight = true;
  fetch(PROPOSAL_API_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify(pollState)
  })
    .then((resp) => {
      if (resp.status === 401) {
        ADMIN_MODE = false;
        adminToken = null;
        try { sessionStorage.removeItem(ADMIN_TOKEN_KEY); } catch {}
        applyAdminMode();
        toast('Admin session expired. Sign in again.');
        throw new Error('unauthorized');
      }
      if (!resp.ok) throw new Error(`Proposal save failed (${resp.status})`);
      toast('Proposal saved.');
    })
    .catch((err) => {
      if (err?.message === 'unauthorized') return;
      console.warn(err);
      toast('Proposal save failed; change cached locally.');
    })
    .finally(() => {
      saveInFlight = false;
      if (pendingSave && ADMIN_MODE) { pendingSave = false; scheduleProposalSave(); }
    });
}

function showAuthModal(msg = '') {
  els.authPassword.value = '';
  els.authError.textContent = msg || 'Invalid token.';
  els.authError.hidden = !msg;
  els.authSubmit.disabled = false;
  els.authModal.hidden = false;
  window.setTimeout(() => els.authPassword.focus(), 0);
}

function hideAuthModal() {
  els.authModal.hidden = true;
  els.authPassword.value = '';
  els.authError.hidden = true;
  scheduleIdentityPolling();
}

function exitAdminIntent() {
  const url = new URL(window.location.href);
  url.searchParams.delete('admin');
  window.history.replaceState({}, '', url.pathname + url.search + url.hash);
  ADMIN_INTENT = false;
  ADMIN_MODE = false;
  adminToken = null;
  try { sessionStorage.removeItem(ADMIN_TOKEN_KEY); } catch {}
  hideAuthModal();
  applyAdminMode();
}

async function verifyAdminToken(tokenVal) {
  try {
    const resp = await fetch(`${PROPOSAL_API_URL}?auth=check`, {
      cache: 'no-store',
      headers: { Authorization: `Bearer ${tokenVal}` }
    });
    if (resp.ok) return 'ok';
    if (resp.status === 401) return 'bad';
    if (resp.status === 503) return 'unconfigured';
    return 'error';
  } catch {
    return 'error';
  }
}

function unlockAdmin() {
  ADMIN_MODE = true;
  try { sessionStorage.setItem(ADMIN_TOKEN_KEY, adminToken); } catch {}
  hideAuthModal();
  applyAdminMode();
  hydratePollsFromApi();
  refreshResults().catch(() => {});
  if (activeAccount()) refreshSnapshotBalance().catch(() => {});
  scheduleResultsPolling();
  toast('Admin mode unlocked.');
}

async function attemptAdminUnlock() {
  if (!ADMIN_INTENT) return;
  if (!adminToken) return showAuthModal();
  const res = await verifyAdminToken(adminToken);
  if (res === 'ok') return unlockAdmin();
  adminToken = null;
  try { sessionStorage.removeItem(ADMIN_TOKEN_KEY); } catch {}
  if (res === 'bad') showAuthModal('Saved token rejected. Sign in again.');
  else if (res === 'unconfigured') showAuthModal('Server has no admin token configured.');
  else toast('Could not verify admin session.');
}

async function submitAdminAuth() {
  const value = els.authPassword.value.trim();
  if (!value) { els.authError.textContent = 'Enter a token.'; els.authError.hidden = false; return; }
  els.authSubmit.disabled = true;
  els.authError.hidden = true;
  const res = await verifyAdminToken(value);
  if (res !== 'ok') {
    els.authSubmit.disabled = false;
    els.authError.textContent = res === 'bad' ? 'Invalid token.' : res === 'unconfigured' ? 'Server has no admin token configured.' : 'Verification failed.';
    els.authError.hidden = false;
    els.authPassword.select();
    return;
  }
  adminToken = value;
  unlockAdmin();
}

function choiceRowHtml(choice = { name: '', detail: '' }) {
  return `
    <div class="pt-choice-row" data-choice-row>
      <label>Label<input class="pt-input" data-choice-name type="text" maxlength="120" value="${escapeHtml(choice.name || '')}" placeholder="Choice label" required></label>
      <label>Detail<input class="pt-input" data-choice-detail type="text" maxlength="220" value="${escapeHtml(choice.detail || '')}" placeholder="What this option means"></label>
      <button type="button" class="pt-choice-remove" data-remove-choice aria-label="Remove choice">${icon('x', 15)}</button>
    </div>`;
}

function openProposalEditor(poll) {
  if (!ADMIN_MODE) return;
  const closesDefault = new Date(Date.now() + 14 * 86400000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const draft = poll || {
    deckTitle: '', type: 'Proposal', snapshotBlock: DEFAULT_SNAPSHOT_BLOCK, closes: closesDefault,
    title: '', description: '', winnerChoiceId: '',
    choices: [{ id: 'option-a', name: 'Option A', detail: '' }, { id: 'option-b', name: 'Option B', detail: '' }]
  };
  editingProposalId = poll ? poll.id : null;
  els.proposalModalTitle.textContent = poll ? 'Edit proposal' : 'New proposal';
  els.proposalDeckTitleInput.value = draft.deckTitle || '';
  els.proposalTypeInput.value = draft.type || '';
  els.proposalClosesInput.value = closeTimeToInput(draft.closes);
  els.proposalSnapshotInput.value = String(draft.snapshotBlock || DEFAULT_SNAPSHOT_BLOCK);
  els.proposalTitleInput.value = draft.title || '';
  els.proposalDescriptionInput.value = draft.description || '';
  const opts = (draft.choices || []).filter((c) => c?.name).map((c) => {
    const id = c.id || slugify(c.name, '');
    return `<option value="${escapeHtml(id)}"${draft.winnerChoiceId === id ? ' selected' : ''}>${escapeHtml(c.name)}</option>`;
  });
  els.proposalWinnerInput.innerHTML = ['<option value="">None yet</option>', ...opts].join('');
  els.proposalChoicesList.innerHTML = (draft.choices?.length >= 2 ? draft.choices : [{ name: 'Option A', detail: '' }, { name: 'Option B', detail: '' }]).map(choiceRowHtml).join('');
  els.proposalFormError.hidden = true;
  els.proposalModal.hidden = false;
  window.setTimeout(() => els.proposalDeckTitleInput.focus(), 0);
}

function closeProposalEditor() {
  editingProposalId = null;
  els.proposalModal.hidden = true;
  els.proposalForm.reset();
  els.proposalChoicesList.innerHTML = '';
  els.proposalFormError.hidden = true;
  scheduleIdentityPolling();
}

function saveProposalFromForm(event) {
  event.preventDefault();
  if (!ADMIN_MODE) return;
  try {
    const snapshotBlock = Number(els.proposalSnapshotInput.value);
    if (!Number.isSafeInteger(snapshotBlock) || snapshotBlock <= 0) throw new Error('Snapshot block must be a positive whole number.');
    const title = cleanText(els.proposalTitleInput.value, '', 220);
    const deckTitle = cleanText(els.proposalDeckTitleInput.value, '', 80);
    const type = cleanText(els.proposalTypeInput.value, '', 48);
    const description = cleanText(els.proposalDescriptionInput.value, '', 280);
    if (!title || !deckTitle || !type || !description) throw new Error('All text fields are required.');
    const closes = inputToCloseTime(els.proposalClosesInput.value);
    if (!closes) throw new Error('Close time must include a UTC date and time.');
    const seen = new Set();
    const choices = [...els.proposalChoicesList.querySelectorAll('[data-choice-row]')].map((row, i) => {
      const name = cleanText(row.querySelector('[data-choice-name]')?.value, '', 120);
      const detail = cleanText(row.querySelector('[data-choice-detail]')?.value, '', 220);
      if (!name) throw new Error('Every choice needs a label.');
      let id = slugify(name, `choice-${i + 1}`);
      let n = 2;
      while (seen.has(id)) { id = `${slugify(name, `choice-${i + 1}`)}-${n++}`; }
      seen.add(id);
      return { id, name, detail };
    });
    if (choices.length < 2) throw new Error('Add at least two choices.');
    const winnerChoiceId = String(els.proposalWinnerInput.value || '');
    if (winnerChoiceId && !choices.some((c) => c.id === winnerChoiceId)) throw new Error('Winner must match one of the choices.');
    const old = editingProposalId ? polls.find((p) => p.id === editingProposalId) : null;
    const now = new Date().toISOString();
    const existingIds = new Set(polls.map((p) => p.id).filter((id) => id !== editingProposalId));
    let id = old?.id || slugify(deckTitle || title, `proposal-${Date.now().toString(36)}`);
    let s = 2;
    while (!old && existingIds.has(id)) id = `${slugify(deckTitle || title, 'proposal')}-${s++}`;
    const nextPoll = { id, title, deckTitle, type, snapshotBlock, closes, description, winnerChoiceId, choices, createdAt: old?.createdAt || now, updatedAt: now };
    const nextPolls = polls.slice();
    const idx = editingProposalId ? nextPolls.findIndex((p) => p.id === editingProposalId) : -1;
    if (idx >= 0) nextPolls[idx] = nextPoll;
    else nextPolls.unshift(nextPoll);
    pollState = normalizePollState({ version: 1, polls: nextPolls });
    polls = pollState.polls;
    writePollStateCache();
    userSelectedPoll = true;
    selectedPollId = nextPoll.id;
    selectedChoiceId = nextPoll.choices[0].id;
    resetSnapshotBalance();
    scheduleProposalSave();
    closeProposalEditor();
    renderVoting();
    if (activeAccount()) refreshSnapshotBalance().catch(() => {});
    refreshResults().catch(() => {});
  } catch (err) {
    els.proposalFormError.textContent = err?.message || 'Proposal is invalid.';
    els.proposalFormError.hidden = false;
  }
}

function deleteSelectedProposal() {
  if (!ADMIN_MODE) return;
  const poll = selectedPoll();
  if (!poll || polls.length <= 1) { toast('At least one proposal is required.'); return; }
  if (!window.confirm(`Remove "${poll.deckTitle}"?`)) return;
  pollState = normalizePollState({ version: 1, polls: polls.filter((p) => p.id !== poll.id) });
  polls = pollState.polls;
  writePollStateCache();
  userSelectedPoll = false;
  selectedPollId = preferredPollId(polls);
  selectedChoiceId = selectedPoll().choices[0].id;
  resetSnapshotBalance();
  scheduleProposalSave();
  renderVoting();
  refreshResults().catch(() => {});
  toast('Proposal removed.');
}

/* ── Event Binding ──────────────────────────────────────── */
els.connectBtn?.addEventListener('click', () => {
  const acc = activeAccount();
  if (acc) {
    copyText(acc).then(() => toast('Wallet address copied.')).catch(() => {});
    return;
  }
  triggerConnectWallet();
});

els.tabIdentityBtn?.addEventListener('click', () => selectPortalTab('identity'));
els.tabBadgeBtn?.addEventListener('click', () => selectPortalTab('badge'));
els.tabVotingBtn?.addEventListener('click', () => selectPortalTab('voting'));

document.querySelector('.pt-tabs')?.addEventListener('keydown', (event) => {
  const tabs = visibleTabEntries();
  const idx = tabs.findIndex((t) => t.btn === document.activeElement);
  if (idx < 0) return;
  let next = -1;
  if (event.key === 'ArrowRight') next = (idx + 1) % tabs.length;
  else if (event.key === 'ArrowLeft') next = (idx - 1 + tabs.length) % tabs.length;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = tabs.length - 1;
  else return;
  event.preventDefault();
  selectPortalTab(tabs[next].key);
  tabs[next].btn.focus();
});

els.identityMain.addEventListener('click', (event) => {
  const action = event.target.closest('[data-id-action]')?.dataset.idAction;
  if (!action || idBusy) return;
  if (action === 'connect') triggerConnectWallet();
  else if (action === 'probe') probeAddress();
  else if (action === 'start') startVerification();
  else if (action === 'verify') verifyCode();
  else if (action === 'sign') signAndPair();
  else if (action === 'resend') resendCode();
  else if (action === 'cancel') cancelVerification();
  else if (action === 'restart') { idError = ''; cancelVerification(); }
  else if (action === 'unlink') unlinkIdentity();
  else if (action === 'copy-address' && idStatus.registration) {
    copyText(registeredAddressFor(activeAccount()) || idStatus.registration.lxmfAddress)
      .then(() => toast('LXMF address copied.'))
      .catch(() => toast('Copy failed.'));
  }
});

els.identityMain.addEventListener('input', (event) => {
  if (event.target.id === 'idAddressInput') {
    const before = JSON.stringify(probeFor(lastAddressInput));
    lastAddressInput = event.target.value;
    if (JSON.stringify(probeFor(lastAddressInput)) !== before) renderIdentity();
    return;
  }
  if (!event.target.matches('[data-code-box]')) return;
  const boxes = [...els.identityMain.querySelectorAll('[data-code-box]')];
  const box = event.target;
  box.value = normalizeCode(box.value).slice(-1);
  codeInput = readCodeBoxes();
  if (box.value) boxes[boxes.indexOf(box) + 1]?.focus();
});

els.identityMain.addEventListener('keydown', (event) => {
  if (event.target.id === 'idAddressInput' && event.key === 'Enter') {
    event.preventDefault();
    if (idBusy) return;
    if (probeFor(lastAddressInput).reachable) startVerification();
    else probeAddress();
    return;
  }
  if (!event.target.matches('[data-code-box]')) return;
  if (event.key === 'Enter') {
    event.preventDefault();
    if (!idBusy && idStatus.pending && canEnterCode(idStatus.pending.status)) verifyCode();
    return;
  }
  if (event.key !== 'Backspace' || event.target.value) return;
  const boxes = [...els.identityMain.querySelectorAll('[data-code-box]')];
  const prev = boxes[boxes.indexOf(event.target) - 1];
  if (prev) {
    event.preventDefault();
    prev.value = '';
    prev.focus();
    codeInput = readCodeBoxes();
  }
});

els.identityMain.addEventListener('paste', (event) => {
  if (!event.target.matches('[data-code-box]')) return;
  event.preventDefault();
  const pasted = normalizeCode(event.clipboardData?.getData('text')).slice(0, CODE_LENGTH);
  if (!pasted) return;
  const boxes = [...els.identityMain.querySelectorAll('[data-code-box]')];
  boxes.forEach((box, idx) => { box.value = pasted[idx] || ''; });
  codeInput = pasted;
  boxes[Math.min(pasted.length, boxes.length - 1)]?.focus();
});

els.badgeMain.addEventListener('click', (event) => {
  const action = event.target.closest('[data-badge-action]')?.dataset.badgeAction;
  if (!action) return;
  if (action === 'connect') triggerConnectWallet();
  else if (action === 'claim') claimBadge();
});

// Admin voting listeners
els.proposalStrip?.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-poll]');
  if (!btn) return;
  userSelectedPoll = true;
  selectedPollId = btn.dataset.poll;
  selectedChoiceId = selectedPoll().choices[0].id;
  resetSnapshotBalance();
  renderVoting();
  if (activeAccount()) refreshSnapshotBalance().catch(() => {});
  refreshResults().catch(() => {});
});
els.ballot?.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-choice]');
  if (!btn || btn.disabled) return;
  selectedChoiceId = btn.dataset.choice;
  renderVoting();
});
els.castVoteBtn?.addEventListener('click', () => signSnapshotVote());
els.connectSideBtn?.addEventListener('click', () => triggerConnectWallet());
els.newProposalBtn?.addEventListener('click', () => openProposalEditor(null));
els.editProposalBtn?.addEventListener('click', () => openProposalEditor(selectedPoll()));
els.deleteProposalBtn?.addEventListener('click', deleteSelectedProposal);
els.addChoiceBtn?.addEventListener('click', () => {
  els.proposalChoicesList.insertAdjacentHTML('beforeend', choiceRowHtml());
  els.proposalChoicesList.querySelector('[data-choice-row]:last-child [data-choice-name]')?.focus();
});
els.proposalChoicesList?.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-remove-choice]');
  if (!btn) return;
  if (els.proposalChoicesList.querySelectorAll('[data-choice-row]').length <= 2) {
    toast('At least two choices are required.');
    return;
  }
  btn.closest('[data-choice-row]')?.remove();
});
els.proposalCancelBtn?.addEventListener('click', closeProposalEditor);
els.proposalForm?.addEventListener('submit', saveProposalFromForm);
els.authSubmit?.addEventListener('click', submitAdminAuth);
els.authCancel?.addEventListener('click', exitAdminIntent);
els.authPassword?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); submitAdminAuth(); }
  if (e.key === 'Escape') { e.preventDefault(); exitAdminIntent(); }
});
els.proposalModal?.addEventListener('click', (e) => { if (e.target === els.proposalModal) closeProposalEditor(); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && els.proposalModal && !els.proposalModal.hidden) closeProposalEditor();
});
document.addEventListener('visibilitychange', () => {
  syncCountdown();
  scheduleIdentityPolling();
  scheduleResultsPolling();
  if (!document.hidden) {
    if (activeAccount()) refreshIdentityStatus().catch(() => {});
    if (ADMIN_MODE && activeTab === 'voting') refreshResults({ silent: true }).catch(() => {});
  }
});
window.addEventListener('pagehide', () => {
  stopIdentityPolling();
  stopCountdown();
  stopResultsPolling();
});
window.addEventListener('pageshow', (event) => {
  if (!event.persisted) return;
  syncCountdown();
  scheduleIdentityPolling();
  scheduleResultsPolling();
  if (!document.hidden) {
    if (activeAccount()) refreshIdentityStatus().catch(() => {});
    if (ADMIN_MODE && activeTab === 'voting') refreshResults({ silent: true }).catch(() => {});
  }
});

/* ── Render All & Bootstrap ─────────────────────────────── */
function renderAll() {
  applyAdminMode();
  syncHeaderAndWalletCard();
  renderIdentity();
  renderBadge();
  if (ADMIN_MODE) renderVoting();
}

onAccountChange((next) => {
  account = next;
  idError = '';
  badgeError = '';
  if (!next) {
    identityRequestId += 1;
    identityPollInFlight = false;
    stopIdentityPolling();
    stopCountdown();
    idStatus = { registration: null, pending: null, badge: 'none', probe: null };
    sharedBadge = 'none';
    verificationId = '';
    verifyProof = null;
    resetSnapshotBalance();
    renderAll();
    return;
  }
  verificationId = restoreVerificationId(next);
  resetSnapshotBalance();
  renderAll();
  refreshIdentityStatus({ force: true }).catch((err) => {
    console.warn(err);
    idError = err?.message || 'Registry unavailable.';
    renderIdentity();
  });
  if (ADMIN_MODE) refreshSnapshotBalance().catch(() => {});
});

renderAll();
selectPortalTab(window.location.hash.replace('#', '') || 'identity', { updateHash: Boolean(window.location.hash) });
attemptAdminUnlock();
if (hasPriorWalletSession()) {
  ensureWalletReady().catch((err) => console.warn('Wallet preload skipped:', err));
}
