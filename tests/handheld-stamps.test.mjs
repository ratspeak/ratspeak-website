import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { flasherPage } from './flasher-page.mjs';
import { HANDHELD_BOOT_MS, openHandheldConsole, parseStampLine, readHandheldStampRequests, writeHandheldStamp } from '../assets/js/handheld-stamps.js';
import { targetBits } from '../assets/js/rsnode-stamps.js';

const MATERIAL = 'ab'.repeat(90);

// A handheld's USB console: `answer(line)` returns what the app prints for each line the page sends.
function handheld(answer, { stuckWrites = false } = {}) {
  let controller;
  const sent = [], signals = [];
  const encoder = new TextEncoder(), decoder = new TextDecoder();
  let pending = '';
  const port = {
    sent, signals, closed: false,
    async open() {},
    async setSignals(value) { signals.push(value); },
    readable: new ReadableStream({ start(value) { controller = value; } }),
    // The device leaving USB ends its stream; a stuck port never finishes a write.
    leave() { try { controller.close(); } catch { /* closed */ } },
    writable: new WritableStream({ write(chunk) {
      if (stuckWrites) return new Promise(() => {});
      pending += decoder.decode(chunk);
      const lines = pending.split('\n');
      pending = lines.pop();
      for (const line of lines.filter(Boolean)) {
        sent.push(line);
        for (const reply of answer(line, port)) {
          if (reply === 'LEAVE') port.leave();
          else controller.enqueue(encoder.encode(reply + '\r\n'));
        }
      }
    } }),
    async close() { port.closed = true; }
  };
  return port;
}

test('stamp lines parse out of the console', () => {
  assert.deepEqual(parseStampLine('[STAMPS] {"requests":0,"identity":true}'), { requests: 0, identity: true });
  assert.deepEqual(parseStampLine('12:00 [STAMPS] {"endpoint":1,"saved":false}'), { endpoint: 1, saved: false });
  assert.equal(parseStampLine('[STAMP] destination 0 ready'), null);
  assert.equal(parseStampLine('[STAMPS] not json'), null);
});

test('the page waits for first boot, then reads both requests through log noise', async () => {
  let asked = 0;
  const port = handheld(line => {
    if (line !== 'S') return [];
    asked += 1;
    if (asked === 1) return ['[RUST] created identity 1a2b', '[STAMPS] {"requests":0,"identity":false}'];
    return ['[STAMP] preparing destination 0',
      `[STAMPS] {"endpoint":0,"target":6400,"material":"${MATERIAL}"}`,
      `[STAMPS] {"endpoint":1,"target":6400,"material":"${MATERIAL}"}`,
      '[STAMPS] {"requests":2,"identity":true}'];
  });
  const link = await openHandheldConsole(port);
  try {
    const result = await readHandheldStampRequests(link, 10000);
    assert.equal(result.supported, true);
    assert.deepEqual(result.requests.map(request => [request.endpoint, request.target, request.material.length]), [[0, 6400, 90], [1, 6400, 90]]);
    assert.deepEqual(port.signals, [{ dataTerminalReady: true, requestToSend: false }]);
  } finally {
    await link.close();
  }
  assert.equal(port.closed, true);
});

test('firmware without the stamp command, or a device that holds both, needs nothing', async () => {
  let link = await openHandheldConsole(handheld(() => ['[SERIAL] unknown command; use ? for help']));
  assert.deepEqual(await readHandheldStampRequests(link, 5000), { supported: false });
  await link.close();

  link = await openHandheldConsole(handheld(() => ['[STAMPS] {"requests":0,"identity":true}']));
  assert.deepEqual(await readHandheldStampRequests(link, 5000), { supported: true, requests: [] });
  await link.close();

  link = await openHandheldConsole(handheld(() => []));
  assert.equal(await readHandheldStampRequests(link, 300), null);
  await link.close();
});

test('a stamp handed back is kept only when the app says so', async () => {
  const port = handheld(line => {
    const match = /^S([01]) ([0-9a-f]{28})$/.exec(line);
    return match ? [`[STAMPS] {"endpoint":${match[1]},"saved":${match[1] === '0'}}`] : [];
  });
  const link = await openHandheldConsole(port);
  try {
    assert.equal(await writeHandheldStamp(link, 0, new Uint8Array(14).fill(0x11)), true);
    assert.equal(await writeHandheldStamp(link, 1, new Uint8Array(14).fill(0x22)), false);
    assert.deepEqual(port.sent, ['S0 ' + '11'.repeat(14), 'S1 ' + '22'.repeat(14)]);
  } finally {
    await link.close();
  }
});

test('fixed-point targets round up to whole bits', () => {
  assert.equal(targetBits(6400), 25);
  assert.equal(targetBits(6016), 24);
  assert.equal(targetBits(1), 1);
  assert.equal(targetBits(100 * 256), 32);
});

// The page's own install step, run against a simulated handheld.
const html = flasherPage('download.html');
function extract(name) {
  const match = new RegExp(`(?:async )?function ${name}\\(`).exec(html);
  assert.ok(match, `missing ${name}`);
  const open = html.indexOf('{', match.index);
  let depth = 0, quote = null, escaped = false, comment = null;
  for (let i = open; i < html.length; i++) {
    const c = html[i], next = html[i + 1];
    if (comment) {
      if (comment === '//' ? c === '\n' : c === '*' && next === '/') { if (comment === '/*') i++; comment = null; }
      continue;
    }
    if (quote) {
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '/' && (next === '/' || next === '*')) { comment = c + next; i++; }
    else if (c === '"' || c === "'" || c === '`') quote = c;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return html.slice(match.index, i + 1);
  }
  throw new Error('Unterminated ' + name);
}

function installStep(port, found, overrides = {}) {
  const logs = [], progress = [], searches = [];
  const names = ['provideHandheldStamps', 'openHandheldConsoleWithRetry', 'sameStampRequests', 'handheldStampsNote'];
  const context = {
    openHandheldConsole, readHandheldStampRequests, writeHandheldStamp, HANDHELD_BOOT_MS: 5000,
    STAMP_SEARCH_CAP_MS: 60000, STAMP_SLOW_MS: 10000, setTimeout, clearTimeout,
    sleepMs: ms => new Promise(resolve => setTimeout(resolve, Math.min(ms, 5))),
    state: {}, refreshRnodePortAfterReboot: async () => {},
    findHandheldStamps: requests => {
      searches.push(requests.map(request => request.endpoint));
      return { workers: 3, promise: found ? Promise.resolve(found) : new Promise(() => {}), cancel: () => {} };
    },
    ...overrides
  };
  const page = vm.runInNewContext(names.map(extract).join('\n') + `\n({ ${names.join(', ')} })`, context);
  return {
    page, context, logs, progress, searches,
    run: previous => page.provideHandheldStamps(port, (text, cls) => logs.push(text), (pct, text) => progress.push([pct, text]), previous)
  };
}

const needsBoth = line => line === 'S'
  ? [`[STAMPS] {"endpoint":0,"target":6400,"material":"${MATERIAL}"}`,
    `[STAMPS] {"endpoint":1,"target":6400,"material":"${MATERIAL}"}`, '[STAMPS] {"requests":2,"identity":true}']
  : /^S[01] /.test(line) ? [`[STAMPS] {"endpoint":${line[1]},"saved":true}`] : [];

test('after an install the page starts Ratspeak, finds both stamps, and saves them', async () => {
  const found = { 0: new Uint8Array(14).fill(1), 1: new Uint8Array(14).fill(2), ms: 4200 };
  const port = handheld(needsBoth);
  const step = installStep(port, found);
  const result = await step.run(null);
  assert.equal(result.outcome, 'saved');
  assert.deepEqual(step.searches, [[0, 1]]);
  assert.deepEqual(port.sent.filter(line => line !== 'S'), ['S0 ' + '01'.repeat(14), 'S1 ' + '02'.repeat(14)]);
  assert.deepEqual(step.logs, ['ratspeak: running', 'stamps: finding 2 with 3 workers', 'stamps: found in 4.2 s', 'stamps: saved']);
  assert.deepEqual(step.progress.map(entry => entry[1]), ['Starting Ratspeak…', 'Finding stamps…', 'Saving stamps…']);
  assert.equal(step.page.handheldStampsNote('saved', false), 'Installed. Ratspeak is running, ready for networks that require stamps.');
  assert.equal(step.page.handheldStampsNote('held', true), 'Already up to date. Ratspeak is running, ready for networks that require stamps.');
  assert.equal(port.closed, true);
});

test('old firmware, held stamps, and a silent port never fail the install', async () => {
  let step = installStep(handheld(() => ['[SERIAL] unknown command; use ? for help']), null);
  assert.equal((await step.run(null)).outcome, 'old');
  assert.equal(step.page.handheldStampsNote('old', false), 'Installed. Ratspeak is running.');

  step = installStep(handheld(() => ['[STAMPS] {"requests":0,"identity":true}']), null);
  assert.equal((await step.run(null)).outcome, 'held');
  assert.deepEqual(step.searches, []);

  step = installStep(handheld(() => []), null, { HANDHELD_BOOT_MS: 300 });
  const silent = await step.run(null);
  assert.equal(silent.outcome, 'port');
  assert.ok(step.logs.includes('stamps: device did not come back on this port'));
  assert.equal(step.page.handheldStampsNote('port', false), 'Installed. Choose the port again to finish its stamps.');
});

test('Finish stamps reuses stamps already found for the same requests', async () => {
  const port = handheld(needsBoth);
  const step = installStep(port, null);
  const requests = [0, 1].map(endpoint => ({ endpoint, target: 6400, material: Uint8Array.from(Buffer.from(MATERIAL, 'hex')) }));
  const result = await step.run({ requests, stamps: { 0: new Uint8Array(14).fill(3), 1: new Uint8Array(14).fill(4) } });
  assert.equal(result.outcome, 'saved');
  assert.deepEqual(step.searches, []);
  assert.deepEqual(port.sent.filter(line => line !== 'S'), ['S0 ' + '03'.repeat(14), 'S1 ' + '04'.repeat(14)]);
});

test('the Full launcher restarting into Ratspeak is waited out, and its RNode choice needs no stamps', async () => {
  // The launcher ignores S, counts down, says what it boots, and leaves USB; Ratspeak then answers.
  const launcher = handheld(line => line === 'S' ? ['[LAUNCHER] booting Standalone', 'LEAVE'] : []);
  const ratspeak = handheld(needsBoth);
  const found = { 0: new Uint8Array(14).fill(5), 1: new Uint8Array(14).fill(6), ms: 3000 };
  const step = installStep(launcher, found);
  step.context.refreshRnodePortAfterReboot = async () => { step.context.state.port = ratspeak; };
  const result = await step.run(null);
  assert.equal(result.outcome, 'saved');
  assert.ok(step.logs.includes('ratspeak: restarting'));
  assert.deepEqual(ratspeak.sent.filter(line => line !== 'S'), ['S0 ' + '05'.repeat(14), 'S1 ' + '06'.repeat(14)]);
  assert.equal(launcher.closed, true);

  // The launcher's own words (launcher/src/*/main.cpp).
  const rnode = installStep(handheld(line => line === 'S' ? ['[LAUNCHER] booting RNode'] : []), null);
  assert.equal((await rnode.run(null)).outcome, 'rnode');
  assert.equal(rnode.page.handheldStampsNote('rnode', false), 'Installed. The device is running as an RNode.');
});

test('a port that stops taking writes ends the step instead of hanging it', async () => {
  const step = installStep(handheld(() => [], { stuckWrites: true }), null, { HANDHELD_BOOT_MS: 300 });
  const started = Date.now();
  const result = await step.run(null);
  assert.equal(result.outcome, 'port');
  assert.ok(Date.now() - started < 15000);
});
