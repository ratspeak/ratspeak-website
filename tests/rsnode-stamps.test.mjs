import assert from 'node:assert/strict';
import test from 'node:test';
import { RSNODE_RESULT } from '../assets/js/rsnode-device.js';
import { SUB_STAMPS, STAMP_BITS, readRsnodeStamps, searchStamps, stampHolds, stampMaterial, stampsCheckItem,
  stampsFact, writeRsnodeStamps } from '../assets/js/rsnode-stamps.js';

const fromHex = text => Uint8Array.from(text.match(/../g), pair => parseInt(pair, 16));

// The rsNode bench identity (private key 0x4E × 64) and its stamps at value 25.0, generated with
// upstream RNS 1.6.1 by rsNode's tests/support/generate_destination_stamps.py.
const PUBLIC_KEY = fromHex('1a61189b2818f9111a3280b9cee17fe2edc11271f54c1187e80ddefae590df7d' +
  '8e486e8fb79499dba2a789c6b1639d409495233c79e0eaf52e2ea1fc9dbbb73f');
const LXMF = 'b305ba3b250d83ae0bc8eed4bf12ec14';
const MANAGE = 'd86795120eb37f10954dfe49b9d3f03f';
const LXMF_STAMP = fromHex('22cfa28ee7d785c3b84653ec0de7');
const MANAGE_STAMP = fromHex('d8947f108ccf2d6ab028b3d70ce9');
const CMD_RSNODE = 0x7a;

test('upstream stamps hold over the material the flasher builds', async () => {
  const lxmf = await stampMaterial(LXMF, PUBLIC_KEY, 'lxmf.delivery');
  const manage = await stampMaterial(MANAGE, PUBLIC_KEY, 'rsnode.manage');
  assert.equal(await stampHolds(lxmf, LXMF_STAMP), true);
  assert.equal(await stampHolds(manage, MANAGE_STAMP), true);
  assert.equal(await stampHolds(lxmf, MANAGE_STAMP), false);
});

test('the search core hashes as SHA-256 does', async () => {
  const material = await stampMaterial(LXMF, PUBLIC_KEY, 'lxmf.delivery');
  // An upstream stamp, re-expressed as seed(10) and counter(4), is found by the core at once.
  const counter = (LXMF_STAMP[10] << 24 | LXMF_STAMP[11] << 16 | LXMF_STAMP[12] << 8 | LXMF_STAMP[13]) >>> 0;
  assert.deepEqual(searchStamps(material, LXMF_STAMP.slice(0, 10), counter, 1), LXMF_STAMP);
  assert.equal(searchStamps(material, MANAGE_STAMP.slice(0, 10), 0, 1), null);
  // At a low target it finds stamps that WebCrypto's SHA-256 agrees with.
  for (const seed of [new Uint8Array(10), new Uint8Array(10).fill(0x5a)]) {
    const stamp = searchStamps(material, seed, 0, 1 << 20, 12);
    assert.ok(stamp);
    assert.equal(await stampHolds(material, stamp, 12), true);
  }
  assert.equal(STAMP_BITS, 25);
  assert.throws(() => searchStamps(material, new Uint8Array(10), 0, 1, 33), RangeError);
});

function node(replies) {
  const sent = [];
  return {
    sent,
    session: {
      send: async (command, payload) => { sent.push([command, ...payload]); },
      readFrame: async accept => {
        const reply = replies.shift();
        const frame = reply === undefined ? null : { command: CMD_RSNODE, payload: Uint8Array.from([SUB_STAMPS, ...reply]) };
        return frame && accept(frame) ? frame : null;
      }
    }
  };
}

test('STAMPS reads held bits and writes both stamps', async () => {
  let { session, sent } = node([[RSNODE_RESULT.ok, 0x01]]);
  assert.equal(await readRsnodeStamps(session), 0x01);
  assert.deepEqual(sent, [[CMD_RSNODE, SUB_STAMPS]]);

  ({ session } = node([[RSNODE_RESULT.unsupported]]));
  assert.equal(await readRsnodeStamps(session), null);

  ({ session, sent } = node([[RSNODE_RESULT.ok, 0x03]]));
  assert.equal(await writeRsnodeStamps(session, { lxmf: LXMF_STAMP, manage: MANAGE_STAMP }), 'saved');
  assert.deepEqual(sent, [[CMD_RSNODE, SUB_STAMPS, ...LXMF_STAMP, ...MANAGE_STAMP]]);
  ({ session } = node([[RSNODE_RESULT.refused]]));
  assert.equal(await writeRsnodeStamps(session, { lxmf: LXMF_STAMP, manage: MANAGE_STAMP }), 'refused');
  ({ session } = node([[RSNODE_RESULT.unsupported]]));
  assert.equal(await writeRsnodeStamps(session, { lxmf: LXMF_STAMP, manage: MANAGE_STAMP }), 'unsupported');
  ({ session } = node([]));
  assert.equal(await writeRsnodeStamps(session, { lxmf: LXMF_STAMP, manage: MANAGE_STAMP }), 'no answer');
});

test('stamps read as facts and check items', () => {
  assert.equal(stampsFact('ready', 0x80), 'Ready for networks that require them');
  assert.equal(stampsFact('finding', 0x80), 'Finding them here…');
  assert.equal(stampsFact('old', 0x70), 'Needs a newer rsNode');
  assert.equal(stampsFact('self', 0x80), 'The node finds them in a few minutes');
  assert.equal(stampsFact('self', 0x70), 'The node finds them in about an hour');
  assert.equal(stampsFact(null, 0x80), null);
  assert.deepEqual(stampsCheckItem('ready'), { ok: true, text: 'It has its stamps.' });
  assert.deepEqual(stampsCheckItem('finding'), { ok: false, text: 'Finding its stamps here…' });
  assert.deepEqual(stampsCheckItem('self'), { ok: false, text: 'It is finding its stamps.' });
  assert.deepEqual(stampsCheckItem('old'), { ok: false, text: 'It needs a newer rsNode to use stamps.' });
  assert.equal(stampsCheckItem(null), null);
});

test('a screenless check lists stamps right after the Repeater item', async () => {
  const { rsnodeStatusCheck } = await import('../assets/js/rsnode-device.js');
  const facts = { status: { nodeId: '887A' }, transport: { bootMode: true }, node: { owners: [] },
    rsnode: { release: null, pendingSequence: null, ota: null, wifi: null, node: { repeater: true, forwarding: true } } };
  const items = rsnodeStatusCheck(facts, null, stampsCheckItem('finding'));
  const at = items.findIndex(item => item.text === 'It is running as a Repeater and forwarding.');
  assert.deepEqual(items[at + 1], { ok: false, text: 'Finding its stamps here…' });
  assert.equal(rsnodeStatusCheck(facts, null).some(item => /stamps/.test(item.text)), false);
});
