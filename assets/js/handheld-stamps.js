// Stamps for a Ratspeak handheld over its USB console. The app lists what it needs as public
// stamp material (`S`), and takes back what the page found (`S<endpoint> <hex>`); it checks each
// stamp against its own identity, whose private key never leaves the device.
import { findStamps, stampHex, targetBits } from './rsnode-stamps.js';

const TAG = '[STAMPS] ';
const UNKNOWN = '[SERIAL] unknown command';
const QUERY_INTERVAL_MS = 2000;
export const HANDHELD_BOOT_MS = 60000;
const WRITE_TIMEOUT_MS = 5000;
const fromHex = text => Uint8Array.from(text.match(/../g), pair => parseInt(pair, 16));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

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
 * The app's USB console as lines: { send(text), next(timeoutMs), close() }. next resolves the
 * next line, or null after timeoutMs. DTR on and RTS off, so native USB does not reset the chip.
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
    async send(text) { await writer.write(new TextEncoder().encode(text)); },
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
      try { await reader.cancel(); } catch { /* already closed */ }
      try { reader.releaseLock(); } catch { /* released */ }
      try { writer.releaseLock(); } catch { /* released */ }
      try { await port.close(); } catch { /* already closed */ }
    }
  };
}

/**
 * Ask until the app has its identity (first boot creates it). Resolves
 * { supported: true, requests: [{ endpoint, target, material }] }, or { supported: false } when
 * the firmware has no stamp command, or null when nothing answered within timeoutMs.
 */
export async function readHandheldStampRequests(consoleLink, timeoutMs = HANDHELD_BOOT_MS) {
  const deadline = Date.now() + timeoutMs;
  let requests = [];
  while (Date.now() < deadline) {
    await consoleLink.send('\nS\n');
    const askedAt = Date.now();
    while (Date.now() - askedAt < QUERY_INTERVAL_MS) {
      const line = await consoleLink.next(Math.max(1, QUERY_INTERVAL_MS - (Date.now() - askedAt)));
      if (line === null) break;
      if (line.includes(UNKNOWN)) return { supported: false };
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
