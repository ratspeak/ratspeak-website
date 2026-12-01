// Reticulum 1.6.1 destination stamps for an rsNode, found here instead of on the node.
// A stamp is 14 bytes whose SHA-256 over `destination || public key || name hash || stamp`
// starts with 25 zero bits (Transport.DESTINATION_VALUE); the node checks both before keeping them.
import { RSNODE_RESULT, rsnodeCommand } from './rsnode-device.js';
import { MATERIAL_LEN, STAMP_BITS, STAMP_LEN, searchStamps } from './rsnode-stamps-core.js';

export { STAMP_BITS, STAMP_LEN, searchStamps };
export const SUB_STAMPS = 0x08;
export const STAMP_HELD_LXMF = 0x01;
export const STAMP_HELD_MANAGE = 0x02;
const HELD_BOTH = STAMP_HELD_LXMF | STAMP_HELD_MANAGE;
/** Past this the page stops: the node finds the stamps itself. */
export const STAMP_SEARCH_CAP_MS = 60000;
export const STAMP_SLOW_MS = 10000;
const PLATFORM_NRF52 = 0x70;

const encoder = new TextEncoder();
const fromHex = text => Uint8Array.from(text.match(/../g), pair => parseInt(pair, 16));
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');

/** Words shown for a node's stamps: a fact (`<dd>`) and a check item, by state. */
export const STAMPS_FACT = Object.freeze({
  ready: 'Ready for networks that require them',
  finding: 'Finding them here…',
  old: 'Needs a newer rsNode'
});

export function stampsFact(state, platform) {
  if (state === 'self') return platform === PLATFORM_NRF52 ? 'The node finds them in about an hour' : 'The node finds them in a few minutes';
  return STAMPS_FACT[state] || null;
}

export function stampsCheckItem(state) {
  switch (state) {
    case 'ready': return { ok: true, text: 'It has its stamps.' };
    case 'finding': return { ok: false, text: 'Finding its stamps here…' };
    case 'self': return { ok: false, text: 'It is finding its stamps.' };
    case 'old': return { ok: false, text: 'It needs a newer rsNode to use stamps.' };
    default: return null;
  }
}

async function sha256(bytes) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
}

/** `destination || public key || name hash`, the material both stamps are found over. */
export async function stampMaterial(destination, publicKey, name) {
  const nameHash = (await sha256(encoder.encode(name))).slice(0, 10);
  const material = new Uint8Array(MATERIAL_LEN);
  material.set(typeof destination === 'string' ? fromHex(destination) : destination, 0);
  material.set(publicKey, 16);
  material.set(nameHash, 80);
  return material;
}

function leadingZeroBits(hash) {
  let bits = 0;
  for (const byte of hash) {
    if (byte === 0) { bits += 8; continue; }
    return bits + Math.clz32(byte) - 24;
  }
  return bits;
}

/** Whether `stamp` meets `bits` over `material`, by the platform's own SHA-256. */
export async function stampHolds(material, stamp, bits = STAMP_BITS) {
  const joined = new Uint8Array(material.length + stamp.length);
  joined.set(material, 0);
  joined.set(stamp, material.length);
  return leadingZeroBits(await sha256(joined)) >= bits;
}

function workerCount() {
  const cores = typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 2;
  return Math.max(1, cores - 1);
}

/**
 * Find a stamp for each { key, material } in Web Workers, one search at a time. Returns
 * { workers, promise, cancel }: promise resolves { [key]: stamp, ms } or null once cancelled;
 * it rejects when the search fails.
 */
export function findStamps(searches, bits = STAMP_BITS) {
  const count = workerCount();
  const workers = [];
  let cancelled = false, settle = null;
  const stop = () => { workers.forEach(worker => worker.terminate()); workers.length = 0; };
  const started = performance.now();
  const promise = new Promise((resolve, reject) => {
    settle = resolve;
    (async () => {
      const found = {};
      for (const { key, material } of searches) {
        found[key] = await new Promise((done, fail) => {
          for (let i = 0; i < count; i++) {
            const worker = new Worker(new URL('./rsnode-stamps-worker.js', import.meta.url), { type: 'module' });
            worker.onmessage = event => { stop(); done(event.data); };
            worker.onerror = event => { stop(); fail(new Error(event.message || 'stamp worker failed')); };
            worker.postMessage({ material, bits, seed: crypto.getRandomValues(new Uint8Array(10)) });
            workers.push(worker);
          }
        });
        if (cancelled) return;
        if (!await stampHolds(material, found[key], bits)) throw new Error(`stamp ${key} failed its check`);
      }
      resolve({ ...found, ms: performance.now() - started });
    })().catch(error => { stop(); if (!cancelled) reject(error); });
  });
  return {
    workers: count,
    promise,
    cancel() { if (cancelled) return; cancelled = true; stop(); settle(null); }
  };
}

/** Both rsNode stamps for an IDENTITY reply: resolves { lxmf, manage, ms }. */
export function findRsnodeStamps(identity, bits = STAMP_BITS) {
  const searches = [['lxmf', 'lxmf.delivery', identity.lxmf], ['manage', 'rsnode.manage', identity.manage]];
  let inner = null, cancelled = false;
  const job = { workers: workerCount(), cancel() { cancelled = true; if (inner) inner.cancel(); } };
  job.promise = (async () => {
    const materials = await Promise.all(searches.map(async ([key, name, destination]) =>
      ({ key, material: await stampMaterial(destination, identity.publicKey, name) })));
    if (cancelled) return null;
    inner = findStamps(materials, bits);
    return inner.promise;
  })();
  return job;
}

/** A device's 8.8 fixed-point target as whole leading zero bits; a stamp meeting them meets it. */
export function targetBits(targetFp) {
  return Math.min(32, Math.max(1, Math.ceil(targetFp / 256)));
}

/** STAMPS read: the `held` bits, or null on firmware that predates stamps. */
export async function readRsnodeStamps(session) {
  const reply = await rsnodeCommand(session, SUB_STAMPS);
  if (!reply || reply.result === RSNODE_RESULT.unsupported) return null;
  if (reply.result !== RSNODE_RESULT.ok || reply.body.length !== 1) throw new Error('malformed rsNode stamps reply');
  return reply.body[0];
}

/** STAMPS write: 'saved', 'unsupported', or a reason they were not saved. */
export async function writeRsnodeStamps(session, stamps) {
  const reply = await rsnodeCommand(session, SUB_STAMPS, [...stamps.lxmf, ...stamps.manage]);
  if (!reply) return 'no answer';
  if (reply.result === RSNODE_RESULT.unsupported) return 'unsupported';
  if (reply.result !== RSNODE_RESULT.ok) return reply.result === RSNODE_RESULT.refused ? 'refused' : `result ${reply.result}`;
  return reply.body[0] === HELD_BOTH ? 'saved' : 'refused';
}

export function stampsHeld(held) {
  return held === HELD_BOTH;
}

export { hex as stampHex };
