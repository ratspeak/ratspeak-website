import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  CARD_DATA,
  SCAN_SKIP_LOCK_MS,
  SHAME_BEAT,
  SLIDES,
  actForPhase,
  buildXShareUrl,
  createInitialState,
  generateSampleHex,
  hasNonEmptyInput,
  moodForState,
  reduceState,
} from '../assets/site/year-in-review-core.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('2026.html omits analytics, inline scripts, and external assets', () => {
  const html = read('2026.html');

  assert.ok(!html.includes('_vercel/insights'), 'must omit Vercel insights script on /2026.html');
  assert.ok(!html.includes('googletagmanager'), 'must omit third-party trackers');
  assert.ok(!html.includes('plausible'), 'must omit third-party analytics');

  // Strict script-src 'self': every <script> tag must have a local src and empty body
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length >= 3, 'expected theme-boot, theme, and module scripts');
  for (const [, attrs, body] of scripts) {
    assert.match(attrs, /\bsrc="\/assets\//, `script must load from /assets/: ${attrs}`);
    assert.equal(body.trim(), '', 'strict CSP requires zero inline script bodies');
  }

  // No external stylesheets
  const links = [...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/gi)];
  for (const [tag] of links) {
    assert.ok(!/https?:\/\//i.test(tag), `stylesheet must be local: ${tag}`);
  }

  // Privacy-safe input hygiene + noscript + ARIA live region
  assert.match(html, /novalidate autocomplete="off"/);
  assert.match(html, /data-1p-ignore="true"/);
  assert.match(html, /id="yir-live"[^>]*aria-live="polite"/);
  assert.match(html, /<noscript>/);
  assert.doesNotMatch(html, /<input[^>]*\bname=/i, 'input should omit name to avoid form autofill history');

  // Spoiler-free OG metadata
  assert.match(html, /og:image" content="https:\/\/ratspeak\.org\/assets\/seo\/og-2026\.png\?v=[0-9a-f]{8}"/);
  const ogDesc = html.match(/og:description" content="([^"]+)"/)?.[1] || '';
  assert.ok(!/unknown|shame|joke|0 bytes/i.test(ogDesc), 'OG description must not spoil the punchline');

  // Matches real site chrome (header + footer), omits bottom status line, and links finale "How it works" to docs
  assert.match(html, /<header class="topbar hm-topbar" id="navbar">/);
  assert.match(html, /<footer class="site-foot">/);
  assert.ok(!html.includes('id="yir-foot"'), 'bottom status line should be omitted');
  assert.match(
    html,
    /class="yir-finale-links"[\s\S]*href="https:\/\/docs\.ratspeak\.org\/docs\/concepts\/cryptography-and-protection"[^>]*>How it works/,
  );
});

test('year-in-review JS modules contain zero network calls, zero storage, and zero innerHTML', () => {
  const files = [
    'assets/site/year-in-review-core.js',
    'assets/site/year-in-review-card.js',
    'assets/site/year-in-review.js',
  ];
  const forbidden = [
    /\bfetch\s*\(/,
    /\bXMLHttpRequest\b/,
    /\bsendBeacon\b/,
    /\bWebSocket\b/,
    /\bEventSource\b/,
    /\blocalStorage\b/,
    /\bsessionStorage\b/,
    /document\.cookie/,
    /\bindexedDB\b/,
    /\.innerHTML\b/,
  ];

  for (const file of files) {
    const src = read(file);
    for (const pattern of forbidden) {
      assert.doesNotMatch(src, pattern, `${file} must not match ${pattern}`);
    }
  }
});

test('vercel.json configures clean 308 redirects and strict connect-src none CSP', () => {
  const cfg = JSON.parse(read('vercel.json'));
  const redirects = new Map(cfg.redirects.map((r) => [r.source, r]));

  for (const source of ['/2026', '/year-in-review', '/year-in-review.html', '/wrapped']) {
    const rule = redirects.get(source);
    assert.ok(rule, `missing redirect for ${source}`);
    assert.equal(rule.destination, '/2026.html');
    assert.equal(rule.statusCode, 308);
  }

  const headerRule = cfg.headers.find((h) => h.source === '/2026.html');
  assert.ok(headerRule, 'missing CSP header rule for /2026.html');
  const csp = headerRule.headers.find((h) => h.key === 'Content-Security-Policy')?.value || '';
  assert.ok(csp.includes("connect-src 'none'"), 'CSP must enforce connect-src none');
  assert.ok(csp.includes("form-action 'none'"), 'CSP must enforce form-action none');
  assert.ok(csp.includes("script-src 'self'"), 'CSP must enforce script-src self');
  assert.ok(!csp.includes('unsafe-inline'), 'CSP must not allow unsafe-inline');
});

test('FSM delivers identical zero-data outcome for any input and retains zero user text', () => {
  const samples = [
    '327c1b2f87c9353e01769b01090b18f2',
    '<327c1b2f87c9353e01769b01090b18f2>',
    'cheese',
    '<img src=x onerror=alert(1)>',
    generateSampleHex(),
  ];

  assert.equal(hasNonEmptyInput(''), false);
  assert.equal(hasNonEmptyInput('   \t\n '), false);

  for (const raw of samples) {
    assert.equal(hasNonEmptyInput(raw), true);
    let s = createInitialState();
    s = reduceState(s, { type: 'SUBMIT', nonEmpty: hasNonEmptyInput(raw), now: 1000 });
    assert.equal(s.phase, 'SCANNING');
    assert.ok(!JSON.stringify(s).includes(raw), 'state must never retain user input');

    // Skip lock blocks premature skips
    const blocked = reduceState(s, { type: 'SKIP_SCAN', now: 1000 + SCAN_SKIP_LOCK_MS - 1 });
    assert.equal(blocked.phase, 'SCANNING');

    // Complete scan -> slide 0
    s = reduceState(s, { type: 'SCAN_COMPLETE', epoch: s.epoch });
    assert.equal(s.phase, 'SLIDE');
    assert.equal(s.slideIndex, 0);
    assert.equal(SLIDES[0].verdict, 'Unknown.');

    // Walk through all slides
    for (let i = 1; i < SLIDES.length; i++) {
      s = reduceState(s, { type: 'NEXT' });
      assert.equal(s.phase, 'SLIDE');
      assert.equal(s.slideIndex, i);
    }

    // Cannot jump past maxSlideSeen or out of bounds
    assert.equal(reduceState(s, { type: 'JUMP', index: 99 }), s);

    // Final slide Next -> Surprise Shaming Beat
    s = reduceState(s, { type: 'NEXT' });
    assert.equal(s.phase, 'SHAME');
    assert.equal(moodForState(s), 'judging');
    assert.equal(actForPhase(s.phase), 'shame');
    assert.equal(SHAME_BEAT.verdict, '1.');

    // Shame Next -> Shareable Summary Card
    s = reduceState(s, { type: 'NEXT' });
    assert.equal(s.phase, 'SUMMARY');
    assert.equal(moodForState(s), 'chill');
    assert.equal(CARD_DATA.stamp, 'PRIVATE.');
    assert.equal(CARD_DATA.totalValue, '0 bytes');

    // Replay returns cleanly to ENTRY
    s = reduceState(s, { type: 'REPLAY' });
    assert.equal(s.phase, 'ENTRY');
    assert.equal(moodForState(s), 'curious');
  }
});

test('sample hex generator and X share intent URL are well-formed', () => {
  const hex = generateSampleHex();
  assert.match(hex, /^[0-9a-f]{32}$/);

  const xUrl = new URL(buildXShareUrl());
  assert.equal(xUrl.origin, 'https://x.com');
  assert.equal(xUrl.pathname, '/intent/tweet');
  const text = xUrl.searchParams.get('text') || '';
  assert.ok(text.length > 0 && text.length <= 280, `tweet text should fit 280 chars: ${text.length}`);
  assert.ok(text.includes('https://ratspeak.org/2026'));
  assert.ok(text.includes('0 bytes'));
});
