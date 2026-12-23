// Pure, DOM-free core for the Ratspeak 2026 Year in Review.
// Intentionally retains zero user-supplied input in state.

export const SCAN_SKIP_LOCK_MS = 600;

export const SCAN_STEPS = Object.freeze([
  Object.freeze({
    index: '01',
    pct: 24,
    durationMs: 600,
    line: 'Resolving Reticulum destination hash…',
    tag: 'SCANNING',
    doneTag: '0 PATHS',
  }),
  Object.freeze({
    index: '02',
    pct: 56,
    durationMs: 650,
    line: 'Querying LXMF propagation nodes…',
    tag: 'ENCRYPTED',
  }),
  Object.freeze({
    index: '03',
    pct: 84,
    durationMs: 650,
    line: 'Reconstructing 2026 message graph…',
    tag: '0 HOPS',
  }),
  Object.freeze({
    index: '04',
    pct: 99,
    durationMs: 800,
    line: 'Compiling your 2026 behavioral profile…',
    tag: '0 BYTES',
    pause: true,
  }),
]);

export const SLIDES = Object.freeze([
  Object.freeze({
    id: 'messages',
    label: 'Messages sent in 2026',
    verdict: 'Unknown.',
    body: 'We don’t have a server sitting in the middle counting your messages. They’re encrypted and stay on your devices.',
    accent: 'cipher',
    mood: 'deadpan',
    cta: 'Next',
  }),
  Object.freeze({
    id: 'contacts',
    label: 'Who you talked to most',
    verdict: 'No idea.',
    body: 'Your contacts only exist on your device. Relays just pass encrypted packets along without knowing who’s talking to who.',
    accent: 'avatar',
    mood: 'deadpan',
    cta: 'Next',
  }),
  Object.freeze({
    id: 'hours',
    label: 'Your most active hour',
    verdict: 'Couldn’t tell you.',
    body: 'We don’t track when you open the app or ping push servers to see when you’re up texting at 3am.',
    accent: 'bars',
    mood: 'deadpan',
    cta: 'Next',
  }),
  Object.freeze({
    id: 'locations',
    label: 'Places you messaged from',
    verdict: 'Not tracked.',
    body: 'We never ask for your location, phone number, or SIM. Message over internet, Wi-Fi, Bluetooth, or LoRa radio from wherever.',
    accent: 'coords',
    mood: 'deadpan',
    cta: 'Next',
  }),
  Object.freeze({
    id: 'archetype',
    label: 'Your 2026 archetype',
    verdict: 'Still a stranger.',
    body: 'No account, no ad profile, nothing to sell. A whole year later and we still have no clue who you are.',
    accent: 'ledger',
    mood: 'deadpan',
    cta: 'See your summary',
  }),
]);

export const SHAME_BEAT = Object.freeze({
  eyebrow: 'OKAY, WE FOUND ONE THING',
  label: 'Addresses typed into a website for a Year in Review',
  verdict: '1.',
  body: 'A random website asked for your address and you just typed it in. If you put in a fake one, nice. If that was your real Ratspeak address, come on.',
  proof: 'NOTHING LEFT THIS TAB · 0 REQUESTS · CHECK DEVTOOLS',
  cta: 'Okay, show my card',
});

export const CARD_DATA = Object.freeze({
  brand: 'ratspeak',
  edition: 'PRIVACY EDITION',
  year: '2026',
  titleLines: Object.freeze(['YEAR IN', 'REVIEW.']),
  sublinePrimary: 'We couldn’t track your year.',
  sublineSecondary: 'End-to-end encrypted. No servers, no logs.',
  stamp: 'PRIVATE.',
  rows: Object.freeze([
    Object.freeze({ key: 'Messages sent', value: 'Unknown' }),
    Object.freeze({ key: 'Closest contact', value: 'No idea' }),
    Object.freeze({ key: 'Peak hour', value: 'Couldn’t tell you' }),
    Object.freeze({ key: 'Top locations', value: 'Not tracked' }),
  ]),
  totalKey: 'Data collected',
  totalValue: '0 bytes',
  footLeft: 'Squeak freely.',
  footRight: 'ratspeak.org/2026',
  canonicalUrl: 'https://ratspeak.org/2026',
});

export function hasNonEmptyInput(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

export function generateSampleHex(getBytes) {
  const bytes = new Uint8Array(16);
  if (typeof getBytes === 'function') {
    getBytes(bytes);
  } else if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function createInitialState() {
  return {
    phase: 'ENTRY', // 'ENTRY' | 'SCANNING' | 'SLIDE' | 'SHAME' | 'SUMMARY'
    slideIndex: 0,
    maxSlideSeen: -1,
    direction: 1,
    epoch: 0,
    scanStartedAt: 0,
  };
}

export function reduceState(state, action) {
  const now = typeof action.now === 'number' ? action.now : 0;

  switch (action.type) {
    case 'SUBMIT': {
      if (state.phase !== 'ENTRY' || !action.nonEmpty) return state;
      return {
        ...state,
        phase: 'SCANNING',
        slideIndex: 0,
        maxSlideSeen: -1,
        direction: 1,
        epoch: state.epoch + 1,
        scanStartedAt: now,
      };
    }

    case 'SKIP_SCAN': {
      if (state.phase !== 'SCANNING') return state;
      if (!action.force && now - state.scanStartedAt < SCAN_SKIP_LOCK_MS) return state;
      return {
        ...state,
        phase: 'SLIDE',
        slideIndex: 0,
        maxSlideSeen: 0,
        direction: 1,
        epoch: state.epoch + 1,
      };
    }

    case 'SCAN_COMPLETE': {
      if (state.phase !== 'SCANNING') return state;
      if (typeof action.epoch === 'number' && action.epoch !== state.epoch) return state;
      return {
        ...state,
        phase: 'SLIDE',
        slideIndex: 0,
        maxSlideSeen: 0,
        direction: 1,
        epoch: state.epoch + 1,
      };
    }

    case 'CANCEL_SCAN': {
      if (state.phase !== 'SCANNING') return state;
      return {
        ...state,
        phase: 'ENTRY',
        slideIndex: 0,
        maxSlideSeen: -1,
        direction: -1,
        epoch: state.epoch + 1,
      };
    }

    case 'NEXT': {
      if (state.phase === 'SLIDE') {
        if (state.slideIndex < SLIDES.length - 1) {
          const nextIndex = state.slideIndex + 1;
          return {
            ...state,
            slideIndex: nextIndex,
            maxSlideSeen: Math.max(state.maxSlideSeen, nextIndex),
            direction: 1,
            epoch: state.epoch + 1,
          };
        }
        return {
          ...state,
          phase: 'SHAME',
          direction: 1,
          epoch: state.epoch + 1,
        };
      }
      if (state.phase === 'SHAME') {
        return {
          ...state,
          phase: 'SUMMARY',
          direction: 1,
          epoch: state.epoch + 1,
        };
      }
      return state;
    }

    case 'PREV': {
      if (state.phase === 'SUMMARY') {
        return {
          ...state,
          phase: 'SHAME',
          direction: -1,
          epoch: state.epoch + 1,
        };
      }
      if (state.phase === 'SHAME') {
        return {
          ...state,
          phase: 'SLIDE',
          slideIndex: SLIDES.length - 1,
          direction: -1,
          epoch: state.epoch + 1,
        };
      }
      if (state.phase === 'SLIDE') {
        if (state.slideIndex > 0) {
          return {
            ...state,
            slideIndex: state.slideIndex - 1,
            direction: -1,
            epoch: state.epoch + 1,
          };
        }
        return {
          ...state,
          phase: 'ENTRY',
          slideIndex: 0,
          maxSlideSeen: -1,
          direction: -1,
          epoch: state.epoch + 1,
        };
      }
      return state;
    }

    case 'JUMP': {
      if (state.phase !== 'SLIDE' && state.phase !== 'SHAME') return state;
      const target = action.index;
      if (!Number.isInteger(target) || target < 0 || target > state.maxSlideSeen || target >= SLIDES.length) {
        return state;
      }
      if (state.phase === 'SLIDE' && target === state.slideIndex) return state;
      return {
        ...state,
        phase: 'SLIDE',
        slideIndex: target,
        direction: state.phase === 'SHAME' || target < state.slideIndex ? -1 : 1,
        epoch: state.epoch + 1,
      };
    }

    case 'REPLAY': {
      return {
        ...createInitialState(),
        epoch: state.epoch + 1,
      };
    }

    default:
      return state;
  }
}

export function moodForState(state) {
  switch (state.phase) {
    case 'ENTRY':
      return 'curious';
    case 'SCANNING':
      return 'scanning';
    case 'SLIDE':
      return SLIDES[state.slideIndex]?.mood || 'deadpan';
    case 'SHAME':
      return 'judging';
    case 'SUMMARY':
      return 'chill';
    default:
      return 'curious';
  }
}

export function actForPhase(phase) {
  switch (phase) {
    case 'ENTRY':
      return 'entry';
    case 'SCANNING':
      return 'scan';
    case 'SLIDE':
      return 'reveal';
    case 'SHAME':
      return 'shame';
    case 'SUMMARY':
      return 'finale';
    default:
      return 'entry';
  }
}

export function buildXShareUrl() {
  const text = [
    'My 2026 @ratspeakorg Year in Review:',
    '',
    'Messages sent: Unknown',
    'Closest contact: No idea',
    'Data collected: 0 bytes',
    '',
    CARD_DATA.canonicalUrl,
  ].join('\n');
  return `https://x.com/intent/tweet?text=${encodeURIComponent(text)}`;
}
