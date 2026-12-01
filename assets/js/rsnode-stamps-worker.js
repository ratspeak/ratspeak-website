// One share of a stamp search: tries candidates until one meets the target, then reports it.
import { searchStamps } from './rsnode-stamps-core.js';

const CHUNK = 1 << 20;

self.onmessage = event => {
  const { material, bits } = event.data;
  let seed = event.data.seed;
  for (let start = 0; ; start += CHUNK) {
    if (start >= 2 ** 32) {
      seed = crypto.getRandomValues(new Uint8Array(10));
      start = 0;
    }
    const stamp = searchStamps(material, seed, start, CHUNK, bits);
    if (stamp) {
      self.postMessage(stamp);
      return;
    }
  }
};
