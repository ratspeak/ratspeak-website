// Gives each share banner a ?v= fingerprint of its picture: Discord, X, and Telegram keep images by address,
// so a new picture at an old address can stay unseen. Run after changing a banner; --check only reports.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const BANNER = /(https:\/\/ratspeak\.org\/assets\/seo\/(og-[a-z0-9]+\.png))(?:\?v=[0-9a-f]+)?(?=["'])/g;

// The map banner is drawn on request, so its version follows the code that draws it.
const source = (name) => (name === 'og-map.png' ? 'lib/og-map-render.js' : `assets/seo/${name}`);
const version = (name) => createHash('sha256').update(readFileSync(new URL(source(name), root))).digest('hex').slice(0, 8);

export const pages = () => [...readdirSync(root).filter((name) => name.endsWith('.html')).sort(), 'interop/index.html'];
export const versioned = (html) => html.replace(BANNER, (_, url, name) => `${url}?v=${version(name)}`);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const check = process.argv.includes('--check');
  for (const page of pages()) {
    const file = new URL(page, root);
    const html = readFileSync(file, 'utf8');
    const next = versioned(html);
    if (next === html) continue;
    console.log(`${check ? 'out of date' : 'updated'}: ${page}`);
    if (check) process.exitCode = 1;
    else writeFileSync(file, next);
  }
  console.log(`docsImage in ratspeak-docs/docusaurus.config.js: https://ratspeak.org/assets/seo/og-docs.png?v=${version('og-docs.png')}`);
}
