// Stamps for a Ratspeak handheld over its USB console. The app lists what it needs as public
// stamp material (`S`), and takes back what the page found (`S<endpoint> <hex>`); it checks each
// stamp against its own identity, whose private key never leaves the device.
import { findStamps, stampHex, targetBits } from './rsnode-stamps.js';

const TAG = '[STAMPS] ';
const UNKNOWN = '[SERIAL] unknown command';
// The Full package's launcher says which firmware it starts, then restarts into it.
const LAUNCHER_RNODE = '[launcher] booting rnode';
const QUERY_INTERVAL_MS = 2000;
// The launcher's 7 s countdown, two restarts, and Ratspeak's first start.
export const HANDHELD_BOOT_MS = 90000;
const WRITE_TIMEOUT_MS = 5000;
// A device that left USB can leave writes and closes pending forever.
const PORT_STEP_MS = 2000;
const fromHex = text => Uint8Array.from(text.match(/../g), pair => parseInt(pair, 16));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const bounded = (promise, ms) => Promise.race([promise, sleep(ms).then(() => { throw new Error('port timed out'); })]);

/** A `[STAMPS]` line as its JSON object; null for any other line. */
export function parseStampLine(line) {
  const at = line.indexOf(TAG);
  if (at < 0) return null;
  try {
    const value = JSON.parse(line.slice(at + TAG.length));
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

/**
 * The app's USB console as lines: { send(text), next(timeoutMs), close(), closed }. next resolves
 * the next line, or null after timeoutMs or once the device leaves USB (closed is then true). DTR on
 * and RTS off, so native USB does not reset the chip.
 */
export async function openHandheldConsole(port) {
  await port.open({ baudRate: 115200, dataBits: 8, parity: 'none', stopBits: 1, flowControl: 'none', bufferSize: 4096 });
  if (port.setSignals) await port.setSignals({ dataTerminalReady: true, requestToSend: false });
  const reader = port.readable.getReader();
  const writer = port.writable.getWriter();
  const decoder = new TextDecoder();
  const lines = [], waiting = [];
  let partial = '', closed = false;
  (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        partial += decoder.decode(value, { stream: true });
        const parts = partial.split(/\r?\n/);
        partial = parts.pop();
        for (const line of parts) {
          const waiter = waiting.shift();
          if (waiter) waiter(line); else lines.push(line);
        }
      }
    } catch { /* the port closed */ }
    closed = true;
    waiting.splice(0).forEach(waiter => waiter(null));
  })();
  return {
    get closed() { return closed; },
    async send(text) {
      if (closed) throw new Error('the device left USB');
      await bounded(writer.write(new TextEncoder().encode(text)), PORT_STEP_MS);
    },
    next(timeoutMs) {
      if (lines.length) return Promise.resolve(lines.shift());
      if (closed) return Promise.resolve(null);
      return new Promise(resolve => {
        const timer = setTimeout(() => {
          const index = waiting.indexOf(done);
          if (index >= 0) waiting.splice(index, 1);
          resolve(null);
        }, timeoutMs);
        const done = line => { clearTimeout(timer); resolve(line); };
        waiting.push(done);
      });
    },
    async close() {
      try { await bounded(reader.cancel(), PORT_STEP_MS); } catch { /* already closed */ }
      try { reader.releaseLock(); } catch { /* released */ }
      try { writer.releaseLock(); } catch { /* released */ }
      try { await bounded(port.close(), PORT_STEP_MS); } catch { /* already closed */ }
    }
  };
}

/**
 * Ask until the app has its identity (first boot creates it). Resolves
 * { supported: true, requests: [{ endpoint, target, material }] }; { supported: false } when the
 * firmware has no stamp command; { rnode: true } when the launcher starts RNode, which needs none;
 * { gone: true } when the device left USB (the launcher restarting into its firmware); or null when
 * nothing answered within timeoutMs.
 */
export async function readHandheldStampRequests(consoleLink, timeoutMs = HANDHELD_BOOT_MS) {
  const deadline = Date.now() + timeoutMs;
  let requests = [];
  while (Date.now() < deadline) {
    try { await consoleLink.send('\nS\n'); } catch { return { gone: true }; }
    const askedAt = Date.now();
    while (Date.now() - askedAt < QUERY_INTERVAL_MS) {
      const line = await consoleLink.next(Math.max(1, QUERY_INTERVAL_MS - (Date.now() - askedAt)));
      if (line === null) {
        if (consoleLink.closed) return { gone: true };
        break;
      }
      if (line.includes(UNKNOWN)) return { supported: false };
      if (line.toLowerCase().includes(LAUNCHER_RNODE)) return { rnode: true };
      const value = parseStampLine(line);
      if (!value) continue;
      if (Number.isInteger(value.endpoint) && typeof value.material === 'string' && value.material.length === 180) {
        requests.push({ endpoint: value.endpoint, target: value.target, material: fromHex(value.material) });
      } else if (Number.isInteger(value.requests)) {
        if (value.identity && value.requests === requests.length) return { supported: true, requests };
        requests = [];
      }
    }
    await sleep(0);
  }
  return null;
}

/** Hand one stamp back; true once the app checked and kept it. */
export async function writeHandheldStamp(consoleLink, endpoint, stamp, timeoutMs = WRITE_TIMEOUT_MS) {
  await consoleLink.send(`\nS${endpoint} ${stampHex(stamp)}\n`);
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = parseStampLine(await consoleLink.next(deadline - Date.now()) || '');
    if (value && value.endpoint === endpoint && typeof value.saved === 'boolean') return value.saved;
  }
  return false;
}

/** Find every requested stamp in Web Workers; the job's promise resolves { [endpoint]: stamp, ms }. */
export function findHandheldStamps(requests) {
  const bits = Math.max(...requests.map(request => targetBits(request.target)));
  return findStamps(requests.map(request => ({ key: request.endpoint, material: request.material })), bits);
}
