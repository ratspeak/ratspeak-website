// SHA-256 stamp search core, with no imports so Web Workers load it alone.

export const STAMP_LEN = 14;
export const STAMP_BITS = 25;
export const MATERIAL_LEN = 16 + 64 + 10;

// SHA-256 over the material's first block once, then one compression per candidate.
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]);
const IV = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);

function compress(state, block, w, out) {
  for (let i = 0; i < 16; i++) w[i] = block[i];
  for (let i = 16; i < 64; i++) {
    const a = w[i - 15], b = w[i - 2];
    w[i] = (((a >>> 7 | a << 25) ^ (a >>> 18 | a << 14) ^ (a >>> 3)) + w[i - 7] +
      ((b >>> 17 | b << 15) ^ (b >>> 19 | b << 13) ^ (b >>> 10)) + w[i - 16]) | 0;
  }
  let a = state[0], b = state[1], c = state[2], d = state[3], e = state[4], f = state[5], g = state[6], h = state[7];
  for (let i = 0; i < 64; i++) {
    const t1 = (h + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
    const t2 = (((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
    h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
  }
  out[0] = (state[0] + a) | 0; out[1] = (state[1] + b) | 0; out[2] = (state[2] + c) | 0; out[3] = (state[3] + d) | 0;
  out[4] = (state[4] + e) | 0; out[5] = (state[5] + f) | 0; out[6] = (state[6] + g) | 0; out[7] = (state[7] + h) | 0;
}

const word = (bytes, at) => (bytes[at] << 24 | bytes[at + 1] << 16 | bytes[at + 2] << 8 | bytes[at + 3]) | 0;

/**
 * Try `count` candidates over 90-byte `material`: stamp = `seed(10) || counter(4)`, counter from
 * `start`. Returns the stamp, or null. The second SHA-256 block holds material[64..90], the stamp,
 * then padding for 104 bytes.
 */
export function searchStamps(material, seed, start, count, bits = STAMP_BITS) {
  if (!(bits >= 1 && bits <= 32)) throw new RangeError('stamp bits must be 1 to 32');
  const w = new Uint32Array(64), out = new Uint32Array(8), mid = new Uint32Array(8);
  const first = new Uint32Array(16);
  for (let i = 0; i < 16; i++) first[i] = word(material, i * 4);
  compress(IV, first, w, mid);
  const tail = new Uint8Array(64);
  tail.set(material.subarray(64), 0);
  tail.set(seed, 26);
  tail[40] = 0x80;
  tail[62] = (MATERIAL_LEN + STAMP_LEN) * 8 >>> 8;
  tail[63] = ((MATERIAL_LEN + STAMP_LEN) * 8) & 0xff;
  const block = new Uint32Array(16);
  for (let i = 0; i < 16; i++) block[i] = word(tail, i * 4);
  // The counter fills stamp bytes 10..13: tail bytes 36..39, word 9.
  const shift = (32 - bits) % 32;
  for (let n = 0; n < count; n++) {
    const counter = (start + n) >>> 0;
    block[9] = counter | 0;
    compress(mid, block, w, out);
    if ((out[0] >>> shift) === 0) {
      const stamp = new Uint8Array(STAMP_LEN);
      stamp.set(seed, 0);
      stamp[10] = counter >>> 24; stamp[11] = counter >>> 16 & 0xff; stamp[12] = counter >>> 8 & 0xff; stamp[13] = counter & 0xff;
      return stamp;
    }
  }
  return null;
}
