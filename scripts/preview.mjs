// Loopback-only website preview with the real firmware/access endpoints.
import { createServer } from 'node:http';
import { readFile, realpath } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import firmware from '../api/firmware.js';
import rsnodeBeta from '../api/rsnode-beta.js';
import { handheldPackage, handheldRelease } from '../assets/js/handheld-release.js';

const root = await realpath(resolve(dirname(fileURLToPath(import.meta.url)), '..'));
const port = Number(process.env.PORT || 9847);
// A release candidate's images, served as the selected handheld release so it can be installed before
// it is published. Loopback preview only: the public endpoint serves published releases alone.
const localRelease = process.env.HANDHELD_LOCAL_RELEASE ? resolve(process.env.HANDHELD_LOCAL_RELEASE) : null;

async function localHandheld(url) {
  const selected = handheldPackage(handheldRelease(url.searchParams.get('device')),
    url.searchParams.get('package') || undefined);
  const version = url.searchParams.get('version');
  if (!selected || (version && version !== selected.tag)) return [404, 'application/json', '{"error":"not in the local release"}'];
  let bytes;
  try { bytes = await readFile(resolve(localRelease, selected.fileName)); } catch {
    return [404, 'application/json', '{"error":"not in the local release"}'];
  }
  const info = { version: selected.tag, repo: selected.repo, product: 'ratspeak-handheld', board: selected.board,
    package: selected.package, packageLabel: selected.packageLabel, installMode: 'factory', fileName: selected.fileName,
    size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  if (url.searchParams.get('releases') === 'true') return [200, 'application/json', JSON.stringify([info])];
  if (url.searchParams.get('info') === 'true') return [200, 'application/json', JSON.stringify(info)];
  return [200, 'application/octet-stream', bytes];
}
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.webmanifest': 'application/manifest+json' };

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://localhost:${port}`);
    if (url.pathname === '/api/rsnode-beta') {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 4096) { res.writeHead(413).end(); return; }
        chunks.push(chunk);
      }
      const headers = new Headers();
      for (const [name, value] of Object.entries(req.headers)) {
        if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
      }
      // Use the browser's actual loopback host for origin-bound cookies.
      const requestUrl = new URL(req.url, `http://${req.headers.host}`);
      const request = new Request(requestUrl, { method: req.method, headers,
        ...(!['GET', 'HEAD'].includes(req.method) ? { body: Buffer.concat(chunks) } : {}) });
    const response = await rsnodeBeta.fetch(request);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(req.method === 'HEAD' ? undefined : Buffer.from(await response.arrayBuffer()));
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end(); return;
    }
    if (url.pathname === '/api/firmware' && localRelease && url.searchParams.get('source') === 'handheld') {
      const [status, type, body] = await localHandheld(url);
      res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
      res.end(req.method === 'HEAD' ? undefined : body);
      return;
    }
    if (url.pathname === '/api/firmware') {
      const response = await firmware(new Request(url));
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(req.method === 'HEAD' ? undefined : Buffer.from(await response.arrayBuffer()));
      return;
    }
    const pathname = decodeURIComponent(url.pathname === '/' ? '/download.html' : url.pathname);
    if (pathname.split('/').some(part => part.startsWith('.')) || /^\/(api|lib|scripts|tests|node_modules)\//.test(pathname)) {
      res.writeHead(404).end(); return;
    }
    const path = await realpath(resolve(root, '.' + pathname));
    if (!path.startsWith(root + sep) || !types[extname(path)]) {
      res.writeHead(404).end(); return;
    }
    const bytes = await readFile(path);
    res.writeHead(200, { 'Content-Type': types[extname(path)], 'Cache-Control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : bytes);
  } catch (error) {
    res.writeHead(error.code === 'ENOENT' || error.code === 'EISDIR' ? 404 : 500).end();
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`Local preview: http://127.0.0.1:${port}/download.html` +
    (localRelease ? ` (handheld images from ${localRelease})` : ''));
});
