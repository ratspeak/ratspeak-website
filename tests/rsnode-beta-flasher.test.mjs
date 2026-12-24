import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import vm from 'node:vm';
import test from 'node:test';
import { betaRequest, rsnodeBoard, rsnodeBoardForTarget, validUf2, validUpdateMetadata, validateBetaCatalog, verifyBetaDownload, validateBetaManifest } from '../assets/js/rsnode-beta.js';
import { sha256Hex } from '../assets/js/handheld-release.js';
import { flasherPage } from './flasher-page.mjs';

globalThis.crypto ||= webcrypto;
const html = flasherPage('flash.html');

function extractFunction(name) {
  const match = new RegExp(`(?:async )?function ${name}\\(`).exec(html);
  assert.ok(match, `missing ${name}`);
  const start = match.index;
  const open = html.indexOf('{', start);
  let depth = 0;
  let quote = null;
  let escaped = false;
  let lineComment = false;
  let blockComment = false;
  for (let i = open; i < html.length; i++) {
    const c = html[i], next = html[i + 1];
    if (lineComment) { if (c === '\n') lineComment = false; continue; }
    if (blockComment) { if (c === '*' && next === '/') { blockComment = false; i++; } continue; }
    if (quote) {
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '/' && next === '/') { lineComment = true; i++; continue; }
    if (c === '/' && next === '*') { blockComment = true; i++; continue; }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if (c === '{') depth++;
    if (c === '}' && --depth === 0) return html.slice(start, i + 1);
  }
  throw new Error('Unterminated ' + name);
}

async function fixture(id = 'heltec-v4') {
  const board = rsnodeBoard(id);
  const bytes = new Uint8Array(0x10000);
  bytes[0] = 0xe9;
  bytes[2] = 2;
  bytes[3] = board.flashSize === '8MB' ? 0x30 : 0x40;
  bytes[12] = 9;
  const manifest = { schemaVersion: 1, product: 'rsnode', board: id, version: '1.0.0-beta.test',
    installMode: 'factory', chipFamily: 'ESP32-S3', flashSize: board.flashSize, flashMode: 'dio', flashFreq: '40m',
    parts: [{ path: 'firmware.bin', offset: 0, size: bytes.length, sha256: await sha256Hex(bytes) }] };
  const zip = { file: name => name === 'firmware.bin' ? { async: async () => bytes } : null };
  const metadata = { id, label: board.label, version: manifest.version, fileName: id + '.zip',
    size: 100, sha256: 'a'.repeat(64), chipFamily: 'ESP32-S3', installMode: 'factory', flashSize: board.flashSize };
  return { bytes, manifest, zip, metadata };
}

// A T114 UF2: `blocks` contiguous 256-byte payloads from the app base, as make-uf2.py writes them.
function uf2(blocks = 3, edit = () => {}) {
  const bytes = new Uint8Array(blocks * 512);
  const view = new DataView(bytes.buffer);
  for (let index = 0; index < blocks; index++) {
    const words = [0x0a324655, 0x9e5d5157, 0x2000, 0x26000 + index * 256, 256, index, blocks, 0xada52840];
    words.forEach((word, i) => view.setUint32(index * 512 + i * 4, word, true));
    view.setUint32(index * 512 + 508, 0x0ab16f30, true);
    edit(view, index * 512);
  }
  return bytes;
}

async function uf2Fixture(bytes = uf2()) {
  const manifest = { schemaVersion: 1, product: 'rsnode', board: 'heltec-t114', version: '1.1.2', installMode: 'uf2',
    chipFamily: 'nRF52840', parts: [{ path: 'firmware.uf2', size: bytes.length, sha256: await sha256Hex(bytes) }] };
  const zip = { file: name => name === 'firmware.uf2' ? { async: async () => bytes } : null };
  const metadata = { id: 'heltec-t114', label: 'Heltec T114', version: '1.1.2', fileName: 'rsnode-heltec-t114-1.1.2.zip',
    size: 100, sha256: 'a'.repeat(64), chipFamily: 'nRF52840', installMode: 'uf2' };
  return { bytes, manifest, zip, metadata };
}

test('beta board catalog permits only the reviewed targets, each with its install kind', async () => {
  for (const id of ['heltec-v3', 'heltec-v4', 'heltec-v4-r8', 'heltec-v4-r8-tft', 'heltec-wsl-v3', 'tbeam-supreme', 'tbeam-1w']) {
    const f = await fixture(id);
    assert.deepEqual(validateBetaCatalog({ boards: [f.metadata] }), [f.metadata]);
  }
  const t114 = (await uf2Fixture()).metadata;
  assert.deepEqual(validateBetaCatalog({ boards: [t114] }), [t114]);
  for (const id of ['constructor', '__proto__', 'tdeck', 't-echo-plus']) assert.equal(rsnodeBoard(id), null);
  const { metadata } = await fixture();
  for (const change of [{ id: 'heltec-t114' }, { flashSize: '8MB' }, { sha256: null }, { size: 0 },
    { size: 5 * 1024 * 1024 }, { chipFamily: 'ESP32' }, { installMode: 'uf2' }, { fileName: '../secret.zip' }]) {
    assert.throws(() => validateBetaCatalog({ boards: [{ ...metadata, ...change }] }));
  }
  for (const change of [{ chipFamily: 'ESP32-S3' }, { installMode: 'factory' }, { flashSize: '16MB' }]) {
    assert.throws(() => validateBetaCatalog({ boards: [{ ...t114, ...change }] }), JSON.stringify(change));
  }
  assert.throws(() => validateBetaCatalog({ boards: [metadata, metadata] }));
});

test('a T114 package installs a verified UF2 for its bootloader drive, never through esptool', async () => {
  const f = await uf2Fixture();
  const prepared = await validateBetaManifest(f.zip, f.manifest, f.metadata);
  assert.equal(prepared.installMode, 'uf2');
  assert.equal(prepared.fileName, 'rsnode-heltec-t114-1.1.2.uf2');
  assert.equal(prepared.drive, 'HT-n5262');
  assert.deepEqual(prepared.bytes, f.bytes);
  const board = rsnodeBoard('heltec-t114');
  assert.equal(validUf2(uf2(), board), true);
  assert.equal(validUf2(uf2(3, (view, at) => view.setUint32(at + 28, 0x1b57745f, true)), board), false, 'family');
  assert.equal(validUf2(uf2(3, (view, at) => at === 512 && view.setUint32(at + 12, 0x27000, true)), board), false, 'gap');
  assert.equal(validUf2(uf2(3, (view, at) => view.setUint32(at, 0, true)), board), false, 'magic');
  assert.equal(validUf2(uf2((0xe8000 - 0x26000) / 256 + 1), board), false, 'storage');
  assert.equal(validUf2(uf2().slice(0, 700), board), false, 'truncated');
  const changed = uf2();
  changed[600] ^= 1;
  await assert.rejects(validateBetaManifest(f.zip, { ...f.manifest, parts: [{ ...f.manifest.parts[0], sha256: await sha256Hex(changed) }] }, f.metadata), /verification/);
  await assert.rejects(validateBetaManifest(f.zip, { ...f.manifest, installMode: 'factory' }, f.metadata));
  await assert.rejects(validateBetaManifest((await uf2Fixture(uf2(2, (view, at) => view.setUint32(at + 28, 0, true)))).zip,
    (await uf2Fixture(uf2(2, (view, at) => view.setUint32(at + 28, 0, true)))).manifest, f.metadata), /does not match this board/);
  const factory = await fixture();
  await assert.rejects(validateBetaManifest(factory.zip, factory.manifest, f.metadata));
});

test('a T-Echo package installs through its own drive and stops at its storage pages', async () => {
  const bytes = uf2();
  const manifest = { schemaVersion: 1, product: 'rsnode', board: 't-echo', version: '1.1.3', installMode: 'uf2',
    chipFamily: 'nRF52840', parts: [{ path: 'firmware.uf2', size: bytes.length, sha256: await sha256Hex(bytes) }] };
  const zip = { file: name => name === 'firmware.uf2' ? { async: async () => bytes } : null };
  const metadata = { id: 't-echo', label: 'LilyGO T-Echo', version: '1.1.3', fileName: 'rsnode-t-echo-1.1.3.zip',
    size: 100, sha256: 'a'.repeat(64), chipFamily: 'nRF52840', installMode: 'uf2' };
  assert.deepEqual(validateBetaCatalog({ boards: [metadata] }), [metadata]);
  const prepared = await validateBetaManifest(zip, manifest, metadata);
  assert.equal(prepared.fileName, 'rsnode-t-echo-1.1.3.uf2');
  assert.equal(prepared.drive, 'TECHOBOOT');
  const board = rsnodeBoard('t-echo');
  assert.equal(validUf2(uf2((0xef000 - 0x26000) / 256), board), true, 'fills the application region');
  assert.equal(validUf2(uf2((0xef000 - 0x26000) / 256 + 1), board), false, 'storage');
  await assert.rejects(validateBetaManifest(zip, { ...manifest, board: 'heltec-t114' }, metadata));
});

test('the ThinkNode M1 and the RAK4631 install from a UF2 up to the T-Echo\'s storage pages, and only a recorded drive is named', async () => {
  for (const [id, label, drive] of [['thinknode-m1', 'Elecrow ThinkNode M1', null], ['rak4631', 'RAK4631', 'RAK4631']]) {
    const bytes = uf2();
    const manifest = { schemaVersion: 1, product: 'rsnode', board: id, version: '1.2.0-test', installMode: 'uf2',
      chipFamily: 'nRF52840', parts: [{ path: 'firmware.uf2', size: bytes.length, sha256: await sha256Hex(bytes) }] };
    const zip = { file: name => name === 'firmware.uf2' ? { async: async () => bytes } : null };
    const metadata = { id, label, version: '1.2.0-test', fileName: `rsnode-${id}-1.2.0-test.zip`,
      size: 100, sha256: 'a'.repeat(64), chipFamily: 'nRF52840', installMode: 'uf2' };
    assert.deepEqual(validateBetaCatalog({ boards: [metadata] }), [metadata]);
    const prepared = await validateBetaManifest(zip, manifest, metadata);
    assert.deepEqual([prepared.installMode, prepared.board, prepared.boardLabel, prepared.fileName, prepared.drive],
      ['uf2', id, label, `rsnode-${id}-1.2.0-test.uf2`, drive]);
    const board = rsnodeBoard(id);
    assert.deepEqual(board.uf2, { base: 0x26000, end: 0xef000, family: 0xada52840, ...(drive ? { drive } : {}) });
    assert.equal(validUf2(uf2((0xef000 - 0x26000) / 256), board), true, 'fills the application region');
    assert.equal(validUf2(uf2((0xef000 - 0x26000) / 256 + 1), board), false, 'storage');
    assert.equal(validUf2(uf2(3, (view, at) => view.setUint32(at + 28, 0x1b57745f, true)), board), false, 'family');
    assert.equal(validUf2(uf2(3, (view, at) => view.setUint32(at + 12, 0x27000 + at / 2, true)), board), false, 'base');
    await assert.rejects(validateBetaManifest(zip, { ...manifest, board: 't-echo' }, metadata));
    await assert.rejects(validateBetaManifest(zip, { ...manifest, installMode: 'factory' }, metadata));
    // A UF2 board reinstalls through its bootloader: it takes no signed update.
    assert.throws(() => validateBetaCatalog({ boards: [{ ...metadata, update: { fileName: `rsnode-${id}.rsota`, size: 1_500_000,
      sha256: 'b'.repeat(64), sequence: 7, otaTarget: `70:71:${board.otaBoard.toString(16)}`, releaseKeyId: '0011223344556677', version: '1.2.0' } }] }));
    for (const change of [{ chipFamily: 'ESP32-S3' }, { installMode: 'factory' }, { flashSize: '8MB' }]) {
      assert.throws(() => validateBetaCatalog({ boards: [{ ...metadata, ...change }] }), JSON.stringify(change));
    }
  }
});

test('the new boards resolve from their update targets, and the two with no screen are marked', () => {
  const expected = { 'thinknode-m1': [0xc4, 'Elecrow ThinkNode M1', 'nRF52840', 'uf2', true],
    'rak4631': [0x51, 'RAK4631', 'nRF52840', 'uf2', false],
    'heltec-wsl-v3': [0xba, 'Heltec Wireless Stick Lite V3', 'ESP32-S3', 'factory', false],
    'tbeam-supreme': [0x3d, 'LilyGO T-Beam Supreme', 'ESP32-S3', 'factory', true],
    'tbeam-1w': [0x45, 'LilyGO T-Beam 1W', 'ESP32-S3', 'factory', true] };
  for (const [id, [target, label, chipFamily, installMode, screen]] of Object.entries(expected)) {
    const board = rsnodeBoardForTarget(target);
    assert.deepEqual([board.id, board.label, board.chipFamily, board.installMode, board.screen !== false],
      [id, label, chipFamily, installMode, screen], id);
    assert.deepEqual(rsnodeBoard(id), board);
  }
  // The wire identities they borrow still name their own boards.
  assert.deepEqual([0x44, 0x3a].map(target => rsnodeBoardForTarget(target).id), ['t-echo', 'heltec-v3']);
  assert.equal(rsnodeBoardForTarget(0x99), null);
  const ids = ['heltec-v3', 'heltec-v4', 'heltec-v4-r8', 'heltec-v4-r8-tft', 'heltec-t114', 't-echo', 'thinknode-m1', 'rak4631', 'heltec-wsl-v3', 'tbeam-supreme', 'tbeam-1w'];
  assert.equal(new Set(ids.map(id => rsnodeBoard(id).otaBoard)).size, ids.length);
  assert.deepEqual(ids.filter(id => rsnodeBoard(id).screen === false), ['rak4631', 'heltec-wsl-v3']);
  // The nRF52840 boards have no Wi-Fi; every ESP32-S3 board has it.
  assert.deepEqual(ids.filter(id => rsnodeBoard(id).wifi === false), ['heltec-t114', 't-echo', 'thinknode-m1', 'rak4631']);
  for (const id of ids) assert.equal(rsnodeBoard(id).wifi === false, rsnodeBoard(id).chipFamily === 'nRF52840', id);
  // The Stick Lite and T-Beam Supreme install as 8 MB ESP32-S3 factory boards, like the V3; T-Beam 1W as 16 MB like the V4.
  const install = ({ chipFamily, installMode, flashSize, capacity }) => ({ chipFamily, installMode, flashSize, capacity });
  assert.deepEqual(install(rsnodeBoard('heltec-wsl-v3')), install(rsnodeBoard('heltec-v3')));
  assert.deepEqual(install(rsnodeBoard('tbeam-supreme')), install(rsnodeBoard('heltec-v3')));
  assert.deepEqual(install(rsnodeBoard('tbeam-1w')), install(rsnodeBoard('heltec-v4')));
});

test('the UF2 steps name a drive only when one is recorded, and send a board with no screen to its status check', () => {
  const elements = {};
  const element = id => elements[id] ||= { id, hidden: false, textContent: '', removeAttribute() {} };
  const context = { state: {}, document: { getElementById: element }, rsnodeBoard,
    URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} }, Blob: class {} };
  const { showRsnodeUf2 } = vm.runInNewContext([extractFunction('rsnodeBoardScreenless'), extractFunction('showRsnodeUf2'),
    '({ showRsnodeUf2 })'].join('\n'), context);
  const prepared = (board, drive) => ({ bytes: new Uint8Array(512), fileName: `rsnode-${board}.uf2`, drive, board });
  const shown = () => [elements.rsnodeUf2Named.hidden, elements.rsnodeUf2Unnamed.hidden, elements.rsnodeUf2Drive.textContent,
    elements.rsnodeUf2Next.textContent];
  showRsnodeUf2(prepared('t-echo', 'TECHOBOOT'));
  assert.deepEqual(shown(), [false, true, 'TECHOBOOT', 'Once it restarts, connect it here to finish its setup.']);
  showRsnodeUf2(prepared('thinknode-m1', null));
  assert.deepEqual(shown(), [true, false, '', 'Once it restarts, connect it here to finish its setup.']);
  showRsnodeUf2(prepared('rak4631', 'RAK4631'));
  assert.deepEqual(shown(), [false, true, 'RAK4631',
    'Once it restarts, connect it here to check that it is running and finish its setup.']);
  assert.equal(elements.rsnodeUf2.hidden, false);
  // Either wording reads as one sentence after the reset step.
  assert.match(html, /press RESET twice quickly\. <span id="rsnodeUf2Named">A drive named <strong id="rsnodeUf2Drive"><\/strong> appears\.<\/span><span id="rsnodeUf2Unnamed" hidden>A new drive appears\.<\/span><\/li>/);
  const note = vm.runInNewContext([extractFunction('rsnodeBoardScreenless'), extractFunction('rsnodeFlowNote'), '(rsnodeFlowNote)'].join('\n'),
    { betaStage: 'ready', rsnodeBoardSelect: { value: 'rak4631' }, rsnodeBoard, state: { rsnodeUf2: { board: 'rak4631' } } });
  assert.equal(note(), 'Copy the firmware file to the board, as the steps above show, then connect it to finish its setup.');
});

test('a board may carry a signed update for its own target; boards without one are unchanged', async () => {
  const t114 = (await uf2Fixture()).metadata;
  assert.throws(() => validateBetaCatalog({ boards: [{ ...t114, update: { fileName: 'rsnode-heltec-t114.rsota', size: 1_500_000,
    sha256: 'b'.repeat(64), sequence: 7, otaTarget: '80:81:3c', releaseKeyId: '0011223344556677', version: '1.1.2' } }] }));
  const targets = { 'heltec-v3': '3a', 'heltec-v4': '3f', 'heltec-v4-r8': 'bf', 'heltec-v4-r8-tft': 'c0', 'heltec-wsl-v3': 'ba', 'tbeam-supreme': '3d', 'tbeam-1w': '45' };
  for (const [id, board] of Object.entries(targets)) {
    const { metadata } = await fixture(id);
    const update = { fileName: `rsnode-${id}.rsota`, size: 1_500_000, sha256: 'b'.repeat(64), sequence: 2026110201,
      otaTarget: `80:81:${board}`, releaseKeyId: '0011223344556677', version: '1.0.0-beta.20261102.1' };
    assert.deepEqual(validateBetaCatalog({ boards: [{ ...metadata, update }] }), [{ ...metadata, update }]);
    assert.equal(validUpdateMetadata(undefined, rsnodeBoard(id)), true);
  }
  const { metadata } = await fixture();
  const update = { fileName: 'rsnode-heltec-v4.rsota', size: 1_500_000, sha256: 'b'.repeat(64), sequence: 2026110201,
    otaTarget: '80:81:3f', releaseKeyId: '0011223344556677', version: '1.0.0-beta.20261102.1' };
  for (const change of [{ fileName: 'rsnode-heltec-v4.zip' }, { fileName: '../x.rsota' }, { size: 128 }, { size: 4 * 1024 * 1024 + 1 },
    { size: 1.5 }, { sha256: 'B'.repeat(64) }, { sequence: 0 }, { sequence: 2 ** 32 }, { otaTarget: '80:81:bf' },
    { otaTarget: '80813f' }, { releaseKeyId: '00112233' }, { releaseKeyId: null }, { version: '' }, { version: 'has space' },
    { version: 'x'.repeat(25) }]) {
    assert.throws(() => validateBetaCatalog({ boards: [{ ...metadata, update: { ...update, ...change } }] }), JSON.stringify(change));
  }
  for (const bad of [null, 'update', []]) assert.throws(() => validateBetaCatalog({ boards: [{ ...metadata, update: bad }] }));
});

test('download verification rejects changed bytes and truncated packages', async () => {
  const { metadata } = await fixture();
  const bytes = new Uint8Array([1, 2, 3]);
  metadata.size = bytes.length;
  metadata.sha256 = await sha256Hex(bytes);
  await verifyBetaDownload(bytes.buffer, metadata);
  await assert.rejects(verifyBetaDownload(bytes.slice(0, 2).buffer, metadata), /verification/);
  await assert.rejects(verifyBetaDownload(new Uint8Array([1, 2, 4]).buffer, metadata), /verification/);
});

test('variant confirmation distinguishes the kit from either OLED board', () => {
  const describe = vm.runInNewContext('(' + extractFunction('rsnodeVariantDescription') + ')');
  assert.match(describe('heltec-v4-r8-tft'), /Expansion Kit V2.*touchscreen/);
  assert.match(describe('heltec-v4-r8'), /R8.*OLED/);
  assert.match(describe('heltec-v4'), /R2/);
});

test('a V3 and a Stick Lite V3 share a chip and flash size, so each is confirmed as the V4 variants are', () => {
  const context = { betaBoards: [], isRsnodeSelected: () => true };
  const constant = name => new RegExp(`var ${name} = '(?:[^'\\\\]|\\\\.)*'(?: \\+\\s+'(?:[^'\\\\]|\\\\.)*')*;`).exec(html)[0];
  const page = vm.runInNewContext([constant('RSNODE_V4_NOTE'), constant('RSNODE_V3_NOTE'), constant('RSNODE_TBEAM_SUPREME_NOTE'), constant('RSNODE_TBEAM_1W_NOTE'),
    ...['rsnodeNeedsVariant', 'rsnodeVariantDescription', 'rsnodeVariantNote', 'rsnodeVariantPrompt'].map(extractFunction),
    '({ rsnodeNeedsVariant, rsnodeVariantDescription, rsnodeVariantNote, rsnodeVariantPrompt })'].join('\n'), context);
  const ids = ['heltec-v3', 'heltec-wsl-v3', 'tbeam-supreme', 'tbeam-1w', 'heltec-v4', 'heltec-v4-r8', 'heltec-v4-r8-tft', 'heltec-t114', 't-echo', 'thinknode-m1', 'rak4631'];
  const asked = () => ids.filter(page.rsnodeNeedsVariant);
  // In the picker a V3 is asked only once the catalog also offers another 8 MB ESP32-S3 board.
  context.betaBoards = ['heltec-v3', 'heltec-v4'].map(id => ({ id }));
  assert.deepEqual(asked(), ['heltec-wsl-v3', 'tbeam-supreme', 'tbeam-1w', 'heltec-v4', 'heltec-v4-r8', 'heltec-v4-r8-tft']);
  context.betaBoards = ['heltec-v3', 'heltec-wsl-v3'].map(id => ({ id }));
  assert.deepEqual(asked(), ['heltec-v3', 'heltec-wsl-v3', 'tbeam-supreme', 'tbeam-1w', 'heltec-v4', 'heltec-v4-r8', 'heltec-v4-r8-tft']);
  context.betaBoards = ['heltec-v3', 'tbeam-supreme'].map(id => ({ id }));
  assert.deepEqual(asked(), ['heltec-v3', 'heltec-wsl-v3', 'tbeam-supreme', 'tbeam-1w', 'heltec-v4', 'heltec-v4-r8', 'heltec-v4-r8-tft']);
  // An uploaded package has no catalog beside it: every 8 MB ESP32-S3 board is confirmed in the install dialog.
  Object.assign(context, { betaBoards: [], isRsnodeSelected: () => false });
  assert.deepEqual(asked(), ['heltec-v3', 'heltec-wsl-v3', 'tbeam-supreme', 'tbeam-1w', 'heltec-v4', 'heltec-v4-r8', 'heltec-v4-r8-tft']);
  assert.equal(page.rsnodeVariantDescription('heltec-v3'), 'the Heltec V3, with the small OLED display');
  assert.equal(page.rsnodeVariantDescription('heltec-wsl-v3'), 'the Wireless Stick Lite V3, with no display');
  assert.match(page.rsnodeVariantDescription('tbeam-supreme'), /LilyGO T-Beam Supreme.*SX1262.*SX1268.*not LR1121/);
  assert.match(page.rsnodeVariantNote('tbeam-supreme'), /SX1262.*SX1268.*LR1121/);
  assert.equal(page.rsnodeVariantPrompt('tbeam-supreme'), 'Confirm your board to continue.');
  assert.match(page.rsnodeVariantDescription('tbeam-1w'), /LilyGO T-Beam 1W.*1W PA.*cooling fan/);
  assert.match(page.rsnodeVariantNote('tbeam-1w'), /16 MB flash.*cooling fan.*matched antenna/);
  assert.equal(page.rsnodeVariantPrompt('tbeam-1w'), 'Confirm your board to continue.');
  // The line beside the checkbox says what tells them apart, and what the wrong one does.
  for (const id of ['heltec-v3', 'heltec-wsl-v3']) {
    assert.equal(page.rsnodeVariantNote(id), 'Check for a display: the Heltec V3 has a small OLED; the Wireless Stick Lite V3 has none. ' +
      'Both have the same chip and 8 MB flash and need different firmware. ' +
      'The wrong one leaves a V3\'s display dark, or gives a Stick Lite firmware that expects a display.');
    assert.equal(page.rsnodeVariantPrompt(id), 'Confirm your board to continue.');
  }
  for (const id of ['heltec-v4', 'heltec-v4-r8', 'heltec-v4-r8-tft']) {
    assert.match(page.rsnodeVariantNote(id), /^Check the chip marking or your order details: .* Both V4s have 16 MB flash and need different firmware\.$/);
    assert.equal(page.rsnodeVariantPrompt(id), 'Confirm the V4 variant to continue.');
  }
  // The page ships the V4 line, and names the Stick Lite only once the unlocked picker offers it.
  assert.ok(html.includes(`<p class="rsnode-beta__note" id="rsnodeVariantNote">${page.rsnodeVariantNote('heltec-v4')}</p>`));
  const picker = /rsnodeBoardSelect\.addEventListener\('change'[\s\S]*?updateFlashBtn\(\);/.exec(html)[0];
  assert.match(picker, /getElementById\('rsnodeVariantCheck'\)\.hidden = !metadata \|\| !rsnodeNeedsVariant\(metadata\.id\);/);
  assert.match(picker, /getElementById\('rsnodeVariantNote'\)\.textContent = rsnodeVariantNote\(metadata\.id\);/);
  assert.match(picker, /'I checked that my device is ' \+ rsnodeVariantDescription\(metadata\.id\) \+ '\.'/);
  assert.match(extractFunction('rsnodeReadyText'), /state\.firmwareReady \? 'Ready to flash' : rsnodeVariantPrompt\(metadata\.id\)/);
  assert.match(extractFunction('confirmFactoryInstall'), /'I checked that my device is ' \+ rsnodeVariantDescription\(prepared\.board\) \+ '\.'/);
});

test('all reviewed images validate as offset-zero factory installs with their actual flash settings', async () => {
  for (const id of ['heltec-v3', 'heltec-v4', 'heltec-v4-r8', 'heltec-v4-r8-tft', 'heltec-wsl-v3', 'tbeam-supreme', 'tbeam-1w']) {
    const f = await fixture(id);
    const result = await validateBetaManifest(f.zip, f.manifest, f.metadata);
    assert.equal(result.product, 'rsnode');
    assert.equal(result.board, id);
    assert.equal(result.address, 0);
    assert.equal(result.installMode, 'factory');
    assert.equal(result.flashOptions.flashSize, f.metadata.flashSize);
    assert.equal(result.flashOptions.flashFreq, '40m');
    assert.equal(result.bytes, f.bytes);
  }
});

test('manifest rejects substituted board, update layout, wrong chip, and missing or altered images', async () => {
  const f = await fixture();
  for (const change of [{ board: 'heltec-v4-r8' }, { version: 'other' }, { installMode: 'update' },
    { product: 'ratspeak-handheld' }, { chipFamily: 'ESP32' }, { flashSize: '8MB' }, { flashMode: 'qio' },
    { parts: [{ ...f.manifest.parts[0], offset: 0x10000 }] }, { parts: [{ ...f.manifest.parts[0], path: 'source.tar.gz' }] }]) {
    await assert.rejects(validateBetaManifest(f.zip, { ...f.manifest, ...change }, f.metadata));
  }
  await assert.rejects(validateBetaManifest({ file: () => null }, f.manifest, f.metadata), /missing/);
  f.bytes[200] = 1;
  await assert.rejects(validateBetaManifest(f.zip, f.manifest, f.metadata), /verification/);
});

test('a self-consistent manifest cannot disguise a different image chip or flash header', async () => {
  for (const [offset, value] of [[0, 0], [2, 0], [3, 0x30], [3, 0x4f], [12, 0], [13, 1]]) {
    const f = await fixture();
    f.bytes[offset] = value;
    f.manifest.parts[0].sha256 = await sha256Hex(f.bytes);
    await assert.rejects(validateBetaManifest(f.zip, f.manifest, f.metadata), /chip or flash/);
  }
});

test('beta requests use same-origin non-cached requests and retain auth failure status', async () => {
  const previous = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => { calls.push({ url, options }); return Response.json({ stage: 'terms' }); };
  try {
    await betaRequest('login', { password: 'test-only' });
    await betaRequest('session');
    assert.equal(calls[0].url, '/api/rsnode-beta?action=login');
    assert.equal(calls[0].options.credentials, 'same-origin');
    assert.equal(calls[0].options.cache, 'no-store');
    assert.equal(calls[0].options.redirect, 'error');
    assert.equal(calls[0].options.method, 'POST');
    assert.equal(calls[1].options.method, 'GET');
    assert.equal(calls[1].options.body, undefined);
    globalThis.fetch = async () => Response.json({ error: 'Expired' }, { status: 401 });
    await assert.rejects(betaRequest('catalog'), error => error.status === 401 && error.message === 'Expired');
  } finally { globalThis.fetch = previous; }
});

test('late firmware responses cannot become current after a source, board, or device change', () => {
  const state = { device: 'custom', customSource: 'rsnode', firmwareRequestSerial: 4 };
  const current = vm.runInNewContext('(' + extractFunction('customRequestIsCurrent') + ')', { state });
  assert.equal(current(4, 'rsnode'), true);
  assert.equal(current(3, 'rsnode'), false);
  assert.equal(current(4, 'rnode'), false);
  state.device = 'tdeck';
  assert.equal(current(4, 'rsnode'), false);
});

test('locking clears private bytes, readiness, and package URL without corrupting another source', () => {
  const link = { hidden: false, href: '/private', removeAttribute(name) { delete this[name]; } };
  const state = { rsnodeAsset: new ArrayBuffer(10), rsnodeMetadata: {}, firmwareReady: true,
    firmwareAppBytes: new Uint8Array(10), firmwareBytes: new Uint8Array(10),
    rsnodeBundle: { bytes: new Uint8Array(10) }, rsnodeChoice: { kind: 'update', update: true }, rsnodeMode: 'update' };
  const uf2Shown = [];
  const context = { state, document: { getElementById: () => link }, isRsnodeSelected: () => true,
    showRsnodeUf2: value => uf2Shown.push(value) };
  const clear = vm.runInNewContext('(' + extractFunction('clearRsnodeFirmware') + ')', context);
  clear();
  assert.deepEqual(uf2Shown, [null]);
  for (const key of ['rsnodeAsset', 'rsnodeMetadata', 'firmwareAppBytes', 'firmwareBytes', 'rsnodeBundle', 'rsnodeChoice']) assert.equal(state[key], null);
  assert.equal(state.rsnodeMode, 'install');
  assert.equal(state.firmwareReady, false);
  assert.equal(link.hidden, true);
  assert.equal(link.href, undefined);
  context.isRsnodeSelected = () => false;
  state.firmwareReady = true;
  clear();
  assert.equal(state.firmwareReady, true);
});

test('rsNode never invokes upstream EEPROM provisioning, even with a leftover manual toggle', () => {
  const context = { state: { device: 'custom', rnodeProvision: true }, isRsnodeSelected: () => true,
    isOfficialRnodeFirmwareSelected: () => true };
  const shouldRun = vm.runInNewContext('(' + extractFunction('shouldRunRnodeSetup') + ')', context);
  assert.equal(shouldRun(), false);
  context.isRsnodeSelected = () => false;
  assert.equal(shouldRun(), true);
});

test('an authorized downloaded rsNode ZIP uploaded locally retains factory-install safeguards', async () => {
  const f = await fixture();
  const state = { device: 'custom', customFile: { name: 'rsnode.zip', arrayBuffer: async () => new ArrayBuffer(1) } };
  const context = { state, isRsnodeSelected: () => false,
    window: { JSZip: { loadAsync: async () => f.zip } },
    findManifestFile: () => ({ path: 'manifest.json', file: { async: async () => JSON.stringify(f.manifest) } }),
    validateBetaManifest, uint8ToBstr: value => Buffer.from(value).toString('binary') };
  const prepare = vm.runInNewContext('(' + extractFunction('prepareFileArray') + ')', context);
  const result = await prepare(() => {});
  assert.equal(result.product, 'rsnode');
  assert.equal(result.installMode, 'factory');
  assert.equal(result.board, 'heltec-v4');
  assert.equal(result.fileArray[0].address, 0);
  assert.equal(result.flashOptions.flashSize, '16MB');
  assert.equal(state.firmwareAppBytes, f.bytes);
});

test('an uploaded rsNode package for a UF2 board is turned away as it is chosen, never handed to esptool', async () => {
  const REFUSAL = 'This rsNode package is for a board that installs from a firmware file: choose the board in the rsNode tab to install it.';
  assert.equal(new RegExp("var RSNODE_UF2_UPLOAD = '([^']+)';").exec(html)[1], REFUSAL);
  const manifests = { uf2: { product: 'rsnode', board: 'rak4631', installMode: 'uf2' }, factory: (await fixture()).manifest,
    handheld: { product: 'ratspeak-handheld', installMode: 'uf2' } };
  const file = kind => ({ name: 'package.zip', kind, arrayBuffer: async () => new ArrayBuffer(1) });
  const zipOf = manifest => ({ file: name => name === 'manifest.json' && manifest ? { async: async () => JSON.stringify(manifest) } : null });
  const alerts = [], classes = new Set(['has-file']);
  const state = { flashing: false, firmwareReady: true };
  const context = { state, alert: text => alerts.push(text), updateFlashBtn: () => alerts.push('button'),
    dropZone: { classList: { remove: name => classes.delete(name) } }, fileInput: { value: 'C:\\fakepath\\package.zip' },
    window: { JSZip: { loadAsync: async () => { if (!context.zip) throw new Error('not a ZIP'); return context.zip; } } } };
  const page = vm.runInNewContext([new RegExp("var RSNODE_UF2_UPLOAD = '[^']+';").exec(html)[0],
    ...['uploadedUf2Package', 'refuseUploadedUf2'].map(extractFunction), '({ uploadedUf2Package, refuseUploadedUf2 })'].join('\n'), context);
  // A factory package, another product, a ZIP without a manifest, and one that cannot be read are all left alone.
  for (const zip of [zipOf(manifests.factory), zipOf(manifests.handheld), zipOf(null), null]) {
    context.zip = zip;
    state.customFile = file('kept');
    assert.equal(await page.uploadedUf2Package(state.customFile), false);
    await page.refuseUploadedUf2(state.customFile);
    assert.deepEqual([state.customFile.kind, state.firmwareReady, alerts.length, classes.has('has-file')], ['kept', true, 0, true]);
  }
  // The UF2 package: the choice is undone, and one sentence says where it installs.
  context.zip = zipOf(manifests.uf2);
  state.customFile = file('uf2');
  await page.refuseUploadedUf2(state.customFile);
  assert.deepEqual([state.customFile, state.firmwareReady, classes.has('has-file'), context.fileInput.value], [null, false, false, '']);
  assert.deepEqual(alerts, ['button', REFUSAL]);
  // A file replaced while it was being read is not the one refused.
  alerts.length = 0;
  const first = file('uf2');
  state.customFile = file('another');
  state.firmwareReady = true;
  await page.refuseUploadedUf2(first);
  assert.deepEqual([state.customFile.kind, state.firmwareReady, alerts.length], ['another', true, 0]);
  assert.match(extractFunction('handleFile'), /if \(ext === 'zip'\) refuseUploadedUf2\(file\);/);

  // The install itself refuses too, before esptool is given anything, and says the same sentence.
  const prepare = vm.runInNewContext([new RegExp("var RSNODE_UF2_UPLOAD = '[^']+';").exec(html)[0], '(' + extractFunction('prepareFileArray') + ')'].join('\n'),
    { state: { device: 'custom', customFile: { name: 'rsnode.zip', arrayBuffer: async () => new ArrayBuffer(1) } }, isRsnodeSelected: () => false,
      window: { JSZip: { loadAsync: async () => ({}) } },
      findManifestFile: () => ({ path: 'manifest.json', file: { async: async () => JSON.stringify(manifests.uf2) } }),
      validateBetaManifest: () => { throw new Error('reached the validator'); } });
  await assert.rejects(prepare(() => {}), { message: REFUSAL });
  // The failure card carries that sentence instead of the generic "The install stopped".
  assert.match(html, /if \(message === RSNODE_UF2_UPLOAD\) \{\s+return \{ step: 'install', title: 'This package installs from a file', cause: RSNODE_UF2_UPLOAD, fixes: \[\] \};/);
  const flash = html.slice(html.indexOf('window.startFlash = async function()'), html.indexOf('function isRnodeReconnectSetupIssue'));
  assert.ok(flash.indexOf('await prepareFileArray(logMessage)') < flash.indexOf('new esptool.Transport(state.port)'));
});

test('session reads pause while a cookie-changing authentication request is in progress', async () => {
  let calls = 0;
  const refresh = vm.runInNewContext('(' + extractFunction('refreshBetaSession') + ')', {
    betaAuthBusy: true, betaRequest: async () => { calls++; }
  });
  await refresh(true, true);
  assert.equal(calls, 0);
});

test('flashing and auth mutation prevent source switches', () => {
  for (const [flashing, busy] of [[true, false], [false, true]]) {
    const state = { flashing, customSource: 'rsnode', firmwareRequestSerial: 5 };
    const setSource = vm.runInNewContext('(' + extractFunction('setCustomSource') + ')', { state, betaAuthBusy: busy });
    setSource('rnode');
    assert.equal(state.customSource, 'rsnode');
    assert.equal(state.firmwareRequestSerial, 5);
  }
});

test('rsNode flash checks session, chip and capacity before writing, and uploaded packages skip RNode setup', () => {
  const start = html.indexOf('window.startFlash = async function()');
  const end = html.indexOf('function isRnodeReconnectSetupIssue', start);
  const flash = html.slice(start, end);
  assert.ok(flash.indexOf('await esploader.getFlashSize()') < flash.indexOf('await esploader.writeFlash('));
  assert.ok(flash.indexOf("prepared.product === 'rsnode') needsRnodeSetup = false") < flash.indexOf('confirmFactoryInstall(prepared, keepReview)'));
  assert.match(flash, /prepared\.product === 'rsnode' && isRsnodeSelected\(\)/);
  assert.match(flash, /flashKiB !== expectedKiB/);
  assert.match(html, /prepared\.product === 'rsnode' && rsnodeNeedsVariant\(prepared\.board\) && !isRsnodeSelected\(\)/);
});

test('the picker, the install dialog and the package name each board the same way', () => {
  const server = readFileSync(new URL('../lib/rsnode-beta.js', import.meta.url), 'utf8');
  const labels = Object.fromEntries([...server.matchAll(/'([a-z0-9-]+)': \{ label: '([^']+)'/g)].map(match => [match[1], match[2]]));
  assert.deepEqual(labels, { 'heltec-v3': 'Heltec V3', 'heltec-v4': 'Heltec V4 · R2', 'heltec-v4-r8': 'Heltec V4 · R8',
    'heltec-v4-r8-tft': 'Heltec V4 · R8 TFT', 'heltec-t114': 'Heltec T114', 't-echo': 'LilyGO T-Echo',
    'thinknode-m1': 'Elecrow ThinkNode M1', 'rak4631': 'RAK4631', 'heltec-wsl-v3': 'Heltec Wireless Stick Lite V3',
    'tbeam-supreme': 'LilyGO T-Beam Supreme', 'tbeam-1w': 'LilyGO T-Beam 1W' });
  for (const [id, label] of Object.entries(labels)) assert.equal(rsnodeBoard(id).label, label, id);
});

test('the page names the private boards only in the unlocked picker: its own text names the Heltec V3 and V4 alone', () => {
  const page = readFileSync(new URL('../flash.html', import.meta.url), 'utf8');
  assert.match(page, /<p class="rsnode-beta__note">rsNode is in private beta\./);
  assert.doesNotMatch(page, /T114|T-Echo|ThinkNode M1|RAK4631|Wireless Stick|TECHOBOOT|HT-n5262/i);
});

test('the rsNode pane says what Install erases and what the two modes are, and the Owner is optional everywhere', () => {
  const pane = /id="customSourceRsnode"[\s\S]*?<!-- Upload/.exec(html)[0].replace(/<[^>]+>/g, '');
  assert.match(pane, /Install erases the node: identity, managers, Wi-Fi, Bluetooth pairings, and Repeater settings\./);
  assert.match(pane, /Update requires a compatible package and firmware that supports USB updates\./);
  assert.match(pane, /It runs as an RNode, the radio for one app, or as a Repeater that forwards traffic on its own\./);
  const page = readFileSync(new URL('../flash.html', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /Owner \(required\)|requires (an|one) Owner/);
  assert.match(page, /<legend class="rnode-source__label">Owner \(optional\)<\/legend>/);
  assert.doesNotMatch(pane, /signed OTA/);
  assert.match(extractFunction('confirmFactoryInstall'), /identity, managers, Wi-Fi, Bluetooth pairings, and Repeater settings/);
});

test('Update sends the signed bundle over USB and never runs esptool or erases; Install keeps its path', () => {
  const update = extractFunction('runRsnodeUpdate');
  assert.doesNotMatch(update, /esploader|esptool|writeFlash|eraseAll|shouldEraseBeforeFlash/);
  assert.match(update, /await verifyRsnodeBundle\(bytes, bundle\)/);
  assert.match(update, /streamRsnodeUpdate\(session, bytes,/);
  assert.match(update, /title: 'Update'/);
  assert.ok(update.indexOf('confirmFactoryInstall(') < update.indexOf("betaRequest('session')"));
  assert.ok(update.indexOf("betaRequest('session')") < update.indexOf('openRnodeSerialPort('));
  const start = html.indexOf('window.startFlash = async function()');
  const flash = html.slice(start, html.indexOf('function isRnodeReconnectSetupIssue', start));
  assert.ok(flash.indexOf('rsnodeUpdateChosen()') < flash.indexOf('loadEsptool()'));
  assert.match(extractFunction('shouldEraseBeforeFlash'), /installMode === 'factory'/);
  // Only a node whose firmware cannot take updates is written without the erase.
  const erases = vm.runInNewContext('(' + extractFunction('shouldEraseBeforeFlash') + ')', { state: { eraseAll: false } });
  assert.equal(erases({ product: 'rsnode', installMode: 'factory' }), true);
  assert.equal(erases({ product: 'rsnode', installMode: 'keep' }), false);
  assert.match(flash, /prepared\.product === 'rsnode' && rsnodeKeepsSettings\(\)\) \{\s+prepared\.installMode = 'keep';/);
  assert.match(extractFunction('confirmFactoryInstall'), /review \? review\.title : 'Erase and install'/);
});

test('the pane offers Update only for a board with an update, and the flash button follows the choice', () => {
  const elements = {};
  const element = id => elements[id] ||= { id, hidden: false, disabled: false, textContent: '', innerHTML: '',
    classList: { toggle() {} } };
  const radios = ['update', 'install'].map(value => ({ value, checked: false }));
  const state = { flashing: false, firmwareReady: true, rsnodeMetadata: { id: 'heltec-v4', label: 'Heltec V4 · R2' }, rsnodeChoice: null,
    rsnodeMode: 'install', rsnodeBundle: null };
  const context = { state, betaStage: 'ready', rsnodeChecking: false, rsnodeOwnerBusy: false, rsnodeSettingsBusy: false, rsnodeRepeaterBusy: false,
    FLASH_ICON_HTML: '', isRsnodeSelected: () => true, ADVANCED: true,
    document: { getElementById: element, querySelectorAll: () => radios } };
  const constant = name => new RegExp(`var ${name} = '(?:[^'\\\\]|\\\\.)*';`).exec(html)[0];
  const source = [constant('RSNODE_INSTALL_NOTE'), constant('RSNODE_UPDATE_NOTE'),
    ...['rsnodeUpdateChosen', 'rsnodeKeepsSettings', 'flashButtonLabel', 'advancedButtonLabel', 'setFlashButtonIdleContent', 'renderRsnodeUpdate'].map(extractFunction),
    '({ renderRsnodeUpdate })'].join('\n');
  const { renderRsnodeUpdate } = vm.runInNewContext(source, context);
  element('flashBtn').textContent = 'Flash rsNode';
  renderRsnodeUpdate();
  assert.equal(elements.rsnodeUpdate.hidden, true);
  assert.match(elements.rsnodeInstallNote.textContent, /^Install erases the node: identity, managers, Wi-Fi, Bluetooth pairings, and Repeater settings\./);
  assert.match(elements.rsnodeInstallNote.textContent, /Update requires a compatible package and firmware that supports USB updates\./);
  state.rsnodeMetadata.update = { version: '1.0.0-beta.20261102.1' };
  renderRsnodeUpdate();
  assert.equal(elements.rsnodeUpdate.hidden, false);
  assert.match(elements.rsnodeInstallNote.textContent, /^Update keeps the node's identity, managers, .*; Install erases them\./);
  assert.equal(elements.rsnodeUpdateCheck.textContent, 'Check the node');
  assert.equal(elements.rsnodeUpdateModes.hidden, true);
  state.rsnodeNotice = { text: 'Select the rsNode serial port to check it.', error: false };
  renderRsnodeUpdate();
  assert.equal(elements.rsnodeUpdateStatus.textContent, 'Select the rsNode serial port to check it.');
  assert.equal(elements.rsnodeRecover.hidden, true);
  state.rsnodeNotice = null;
  Object.assign(state, { rsnodeChoice: { kind: 'update', update: true, message: 'Update to 1.0.0-beta.20261102.1.' }, rsnodeMode: 'update',
    rsnodeBundle: { bytes: new Uint8Array(1) } });
  renderRsnodeUpdate();
  assert.equal(elements.rsnodeUpdateStatus.textContent, 'Update to 1.0.0-beta.20261102.1.');
  assert.equal(elements.rsnodeUpdateModes.hidden, false);
  assert.deepEqual(radios.map(radio => radio.checked), [true, false]);
  assert.equal(elements.flashBtn.textContent, 'Connect & update rsNode \u2192');
  state.connected = true;
  renderRsnodeUpdate();
  assert.equal(elements.flashBtn.textContent, 'Update rsNode \u2192');
  assert.equal(elements.rsnodeUpdateCheck.textContent, 'Check again');
  state.rsnodeMode = 'install';
  elements.flashBtn.textContent = 'Update rsNode';
  renderRsnodeUpdate();
  assert.equal(elements.flashBtn.textContent, 'Install rsNode \u2192');
  Object.assign(state, { rsnodeChoice: { kind: 'current', update: false }, rsnodeMode: 'install' });
  elements.flashBtn.textContent = 'Flash rsNode';
  renderRsnodeUpdate();
  assert.equal(elements.rsnodeUpdateModes.hidden, true);
  assert.equal(elements.flashBtn.textContent, 'Erase and reinstall \u2192');
});

// The page's check, recovery and retry code against a stub node, picker and installer.
function installGuard({ choices = [], download = async () => new ArrayBuffer(1), open = async () => ({}) } = {}) {
  const elements = {};
  const element = id => elements[id] ||= { id, hidden: false, disabled: false, textContent: '', className: '',
    classList: { toggle() {}, remove() {} }, addEventListener() {} };
  const update = { version: '1.2.1' };
  const state = { flashing: false, flashComplete: false, firmwareReady: true, connected: true, failure: null, port: {},
    rsnodeMetadata: { id: 'heltec-v4', label: 'Heltec V4 · R2', version: '1.2.1', update }, rsnodeChoice: null, rsnodeNotice: null,
    rsnodeMode: 'install', rsnodeBundle: null };
  const installs = [];
  const context = { ADVANCED: true, state, betaStage: 'ready', navigator: { serial: {} }, isRsnodeSelected: () => true,
    rsnodeChecking: false, rsnodeRecoveryFailed: false, rsnodeOwnerBusy: false, rsnodeSettingsBusy: false, rsnodeRepeaterBusy: false,
    RNODE_REPAIR_SETTLE_MS: 0, RSNODE_CHECK_MS: 0, updateFlashFlow() { context.renderRsnodeUpdate(); },
    rsnodeToolPortFromUser: async () => state.port, rsnodeOtherPorts: async () => [], openRnodeSerialPort: open,
    createRnodeSession: () => ({}), closeRnodeSession: async () => {}, readRsnodeStatus: async () => ({}),
    waitForRsnode: async () => choices[0] !== null, chooseRsnodeInstall: () => choices.shift(),
    betaRequest: download, verifyRsnodeBundle: async () => {},
    window: { startFlash: async () => {
      if (context.rsnodeInstallBlocked()) return;
      installs.push(state.rsnodeMode);
      state.failure = null;
      if (context.fail) state.failure = {};
    } },
    document: { getElementById: element, querySelectorAll: () => [] } };
  const constants = ['RSNODE_INSTALL_NOTE', 'RSNODE_UPDATE_NOTE'].map(name => new RegExp(`var ${name} = '(?:[^'\\\\]|\\\\.)*';`).exec(html)[0]);
  vm.runInNewContext([...constants, ...['rsnodeUpdateChosen', 'rsnodeKeepsSettings', 'rsnodeInstallBlocked', 'rsnodeUpdateMessage', 'rsnodePortError', 'flashButtonLabel',
    'advancedButtonLabel', 'setFlashButtonIdleContent', 'renderRsnodeUpdate', 'updateFlashBtn', 'checkRsnodeNode', 'recoverRsnodeNode']
    .map(extractFunction)].join('\n'), context);
  return { context, state, elements, installs };
}

const MISMATCH = { kind: 'mismatch', update: false, blocked: true, error: true, message: 'Wrong board.' };
const WAITING = { kind: 'wait', update: false, blocked: true, message: 'Finishing.' };

test('a wrong board or an unfinished update turns Install off; only the named recovery goes on', async () => {
  for (const choice of [MISMATCH, WAITING]) {
    const { context, state, elements, installs } = installGuard({ choices: [choice] });
    context.updateFlashBtn();
    assert.equal(elements.flashBtn.disabled, false);
    assert.equal(elements.rsnodeRecover.hidden, true);
    await context.checkRsnodeNode();
    assert.equal(elements.flashBtn.disabled, true);
    assert.equal(elements.rsnodeUpdateStatus.textContent, choice.message);
    assert.equal(elements.rsnodeUpdateCheck.textContent, 'Check again');
    assert.equal(elements.rsnodeUpdateCheck.disabled, false);
    assert.equal(elements.rsnodeRecover.hidden, false);
    await context.window.startFlash();
    assert.deepEqual(installs, []);
    await context.recoverRsnodeNode();
    assert.deepEqual(installs, ['recover']);
    // A cancelled recovery leaves Install off.
    assert.equal(state.rsnodeMode, 'install');
    assert.equal(elements.flashBtn.disabled, true);
    context.fail = true;
    await context.recoverRsnodeNode();
    assert.equal(context.rsnodeRecoveryFailed, true);
  }
});

test('a failed recheck keeps Install off, a clean one turns it on, and a quiet node can still be installed', async () => {
  let busy = false;
  const { context, state, elements } = installGuard({ choices: [MISMATCH, { kind: 'current', update: false, message: 'Up to date.' }],
    open: async () => { if (busy) throw new Error('busy'); return {}; } });
  await context.checkRsnodeNode();
  busy = true;
  await context.checkRsnodeNode();
  assert.equal(elements.flashBtn.disabled, true);
  assert.match(elements.rsnodeUpdateStatus.textContent, /^Could not open the serial port\./);
  busy = false;
  await context.checkRsnodeNode();
  assert.equal(elements.flashBtn.disabled, false);
  assert.equal(elements.rsnodeRecover.hidden, true);
  const quiet = installGuard({ choices: [null] });
  await quiet.context.checkRsnodeNode();
  assert.equal(quiet.state.rsnodeChoice.kind, 'install');
  assert.equal(quiet.elements.flashBtn.disabled, false);
  assert.equal(state.rsnodeMode, 'install');
});

test('a failed update download asks for another check and never points to Install', async () => {
  const offered = { kind: 'update', update: true, message: 'Update.' };
  let fail = true;
  const { context, state, elements } = installGuard({ choices: [offered, offered],
    download: async () => { if (fail) throw new Error('The beta could not be loaded. Try again.'); return new ArrayBuffer(1); } });
  await context.checkRsnodeNode();
  assert.match(elements.rsnodeUpdateStatus.textContent, /^The update did not download\. .*Check again to retry\.$/);
  assert.doesNotMatch(elements.rsnodeUpdateStatus.textContent, /[Ii]nstall/);
  assert.equal(elements.flashBtn.disabled, true);
  fail = false;
  await context.checkRsnodeNode();
  assert.equal(state.rsnodeMode, 'update');
  assert.equal(elements.flashBtn.disabled, false);
});

test('the start handler and Try again respect the block before any port is asked for', () => {
  const start = html.indexOf('window.startFlash = async function()');
  assert.match(html.slice(start, start + 120), /\{\s+if \(rsnodeInstallBlocked\(\)\) return;/);
  const retry = html.slice(html.indexOf("getElementById('resultRetry').addEventListener"), html.indexOf("getElementById('resultPort').addEventListener"));
  assert.match(retry, /if \(!rsnodeInstallBlocked\(\)\) window\.startFlash\(\);\s+else if \(rsnodeRecoveryFailed\) recoverRsnodeNode\(\);\s+else checkRsnodeNode\(\);/);
});
