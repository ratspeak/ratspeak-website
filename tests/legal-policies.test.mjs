import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const main = (page) => page.match(/<main[^>]*>([\s\S]*)<\/main>/)[1];
const sectionIds = (page) => [...main(page).matchAll(/<section id="([^"]+)"/g)].map((match) => match[1]);

const pages = {
  privacy: { file: 'privacy.html', title: 'Privacy Policy', effective: ['2026-11-22', 'November 22, 2026'], toc: true },
  terms: { file: 'terms.html', title: 'Terms of Use', effective: ['2026-11-22', 'November 22, 2026'], toc: true },
  guidelines: { file: 'community-guidelines.html', title: 'Community Guidelines', effective: ['2026-11-22', 'November 22, 2026'], toc: false },
  support: { file: 'support.html', title: 'Support and Safety', effective: null, toc: false }
};

test('policies read as plain documents: title, effective date, introduction, sections, Contact last', () => {
  for (const [name, spec] of Object.entries(pages)) {
    const page = read(spec.file);
    const body = main(page);
    assert.equal([...body.matchAll(/<h1>/g)].length, 1, `${name}: one h1`);
    assert.match(body, new RegExp(`<h1>${spec.title}</h1>`), `${name}: title`);
    if (spec.effective) {
      const [iso, long] = spec.effective;
      assert.match(body, new RegExp(`<p class="policy-date">Effective <time datetime="${iso}">${long}</time></p>`), `${name}: effective date`);
    } else {
      assert.doesNotMatch(body, /policy-date|Effective /, `${name}: no effective date`);
    }
    assert.match(body, /<\/h1>\s*(<p class="policy-date">[\s\S]*?<\/p>\s*)?<p class="policy-intro">/, `${name}: introduction under the title`);
    assert.equal(sectionIds(page).at(-1), 'contact', `${name}: Contact last`);
    assert.match(body, /<section id="contact"><h2>Contact<\/h2>/, `${name}: Contact heading`);
    assert.equal(/<nav class="toc"/.test(body), spec.toc, `${name}: contents list only on the long documents`);
    for (const old of ['legal-hero', 'principle', 'class="notice', 'contact-card', 'class="button', '<button']) {
      assert.ok(!body.includes(old), `${name}: old ${old} remains`);
    }
    for (const href of body.matchAll(/href="mailto:([^"?]+)/g)) {
      assert.equal(href[1], 'mail@ratspeak.org', `${name}: mail links go to mail@ratspeak.org`);
    }
    if (spec.toc) {
      const listed = [...body.match(/<nav class="toc"[\s\S]*?<\/nav>/)[0].matchAll(/href="#([^"]+)"/g)].map((match) => match[1]);
      assert.deepEqual(listed, sectionIds(page), `${name}: contents list every section in order`);
    }
  }
});

test('only the Privacy Policy carries website-only text, marked data-site-only', () => {
  for (const name of ['terms', 'guidelines', 'support']) {
    assert.ok(!read(pages[name].file).includes('data-site-only'), `${name}: website-only text`);
  }
  const privacy = main(read('privacy.html'));
  const website = privacy.match(/<section id="website">[\s\S]*?<\/section>/)[0];
  const siteOnly = [...website.matchAll(/<p data-site-only>([\s\S]*?)<\/p>/g)].map((match) => match[1]);
  assert.equal(siteOnly.length, 2);
  assert.match(siteOnly[0], /^The public network map publishes node records/);
  assert.match(siteOnly[0], /mailto:mail@ratspeak\.org\?subject=Ratspeak%20map%20privacy%20request/);
  assert.match(siteOnly[1], /^The private rsNode beta uses an essential, secure session cookie/);
  assert.ok(website.indexOf('The private rsNode beta') < website.indexOf('<p>If you email'), 'the map and beta cookie come before the support paragraph');
});

test('the Privacy Policy keeps the website-only Onchain Portal section after the website section', () => {
  const page = read('privacy.html');
  const ids = sectionIds(page);
  assert.equal(ids.indexOf('portal'), ids.indexOf('website') + 1);
  const portal = page.match(/<section id="portal" data-site-only>[\s\S]*?<\/section>/)?.[0] || '';
  assert.match(portal, /^<section id="portal" data-site-only><h2>Onchain Portal<\/h2>/);
  assert.match(portal, /use the Ratspeak apps\./);
  for (const item of ['Reachability check:', 'Identity pairing:', 'Badges and perks:', 'Arrival alerts:', 'Voting:']) {
    assert.ok(portal.includes(`<strong>${item}</strong>`), `portal: ${item}`);
  }
  assert.match(portal, /only the portal’s admin mode shows it/);
  assert.match(portal, /local storage/);
  assert.match(portal, /Ratspeak’s alert sender sends an LXMF message/);
  assert.match(portal, /mailto:mail@ratspeak\.org\?subject=Ratspeak%20portal%20privacy%20request/);
});

test('public policies keep the release terms proportionate and complete', () => {
  const privacy = read('privacy.html');
  const terms = read('terms.html');
  const guidelines = read('community-guidelines.html');
  const support = read('support.html');
  const all = [privacy, terms, guidelines, support].join('\n');

  assert.match(privacy, /<h2>Age eligibility<\/h2>/);
  assert.match(terms, /<h2>Eligibility<\/h2>/);
  assert.match(guidelines, /<strong>Violence and targeted harm:<\/strong>/);
  assert.match(guidelines, /<strong>Abuse and exploitation:<\/strong>/);
  assert.ok(
    guidelines.indexOf('Violence and targeted harm') <
      guidelines.indexOf('Abuse and exploitation'),
    'the conduct standard should lead with broad user safety, not one specific abuse category'
  );

  for (const control of ['Block:', 'Leave:', 'Report:']) {
    assert.ok(guidelines.includes(control), `missing ${control} control`);
  }
  assert.match(support, /mail@ratspeak\.org/);
  assert.match(support, /Do not attach illegal, exploitative, or non-consensual material/);

  for (const stale of [
    'Child sexual abuse and exploitation:',
    'Sexual exploitation and abuse:',
    'We prioritize child safety',
    'Do not attach child sexual abuse material',
    'exploit, endanger, sexualize, groom, or solicit a child'
  ]) {
    assert.ok(!all.includes(stale), `stale over-specific policy copy remains: ${stale}`);
  }
});
