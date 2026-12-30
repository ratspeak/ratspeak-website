import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { pages, versioned } from '../scripts/share-image-versions.mjs';

const read = (page) => readFileSync(new URL(`../${page}`, import.meta.url), 'utf8');
const tag = (html, key) => html.match(new RegExp(`(?:property|name)="${key}" content="([^"]+)"`))?.[1];

test('every share banner address matches its current picture', () => {
  const stale = pages().filter((page) => versioned(read(page)) !== read(page));
  assert.deepEqual(stale, [], 'run: node scripts/share-image-versions.mjs');
});

test('each page gives one banner address, so Discord shows one image', () => {
  for (const page of pages()) {
    const html = read(page);
    const image = tag(html, 'og:image');
    if (!image) continue;
    assert.match(image, /^https:\/\/ratspeak\.org\/assets\/seo\/og-[a-z0-9]+\.png\?v=[0-9a-f]{8}$/, page);
    assert.equal(tag(html, 'twitter:image'), image, page);
  }
});
