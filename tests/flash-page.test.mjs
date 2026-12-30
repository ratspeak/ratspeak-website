import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { flasherPage } from './flasher-page.mjs';

const html = flasherPage('flash.html');

function extract(name) {
  const match = new RegExp(`(?:async )?function ${name}\\(|var ${name} = (?!\\{)[^;]*;|var ${name} = `).exec(html);
  assert.ok(match, `missing ${name}`);
  if (match[0].endsWith(';')) return match[0];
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
    else if (c === '}' && --depth === 0) return html.slice(match.index, i + 1) + (html[i + 1] === ';' ? ';' : '');
  }
  throw new Error('Unterminated ' + name);
}

// The named page functions, run against the given context.
function pageFunctions(names, context) {
  const source = names.map(extract).join('\n') + `\n({ ${names.join(', ')} })`;
  return vm.runInNewContext(source, Object.assign(context, { setTimeout, clearTimeout }));
}

const element = () => ({ hidden: false, textContent: '', disabled: false });

test('one button connects and installs: it names the firmware, and asks for the port only when none is chosen', () => {
  const state = { connected: false, customSource: 'rnode', rsnodeMetadata: null, rsnodeChoice: null };
  const context = { ADVANCED: true, state, isRsnodeSelected: () => state.customSource === 'rsnode', rsnodeUpdateChosen: () => false };
  const { advancedButtonLabel } = pageFunctions(['advancedButtonLabel', 'rsnodeKeepsSettings'], context);
  assert.equal(advancedButtonLabel(), 'Connect & install RNode');
  state.customSource = 'upload';
  assert.equal(advancedButtonLabel(), 'Connect & write to device');
  Object.assign(state, { customSource: 'rsnode', rsnodeMetadata: { version: '1.1.7' } });
  assert.equal(advancedButtonLabel(), 'Connect & install rsNode 1.1.7');
  state.connected = true;
  assert.equal(advancedButtonLabel(), 'Install rsNode 1.1.7');
  state.rsnodeChoice = { kind: 'keep', update: false };
  assert.equal(advancedButtonLabel(), 'Install rsNode 1.1.7 and keep settings');
  context.rsnodeUpdateChosen = () => true;
  assert.equal(advancedButtonLabel(), 'Update rsNode');
  // The install itself opens the picker first, and a closed picker installs nothing.
  const start = html.indexOf('window.startFlash = async function()');
  assert.match(html.slice(start, start + 450), /if \(ADVANCED && !state\.connected && state\.firmwareReady && !state\.flashing\) \{\s+if \(!await choosePortForInstall\(\)\) return;/);
});

test('the stamps banner shows only for a connected node in Manage that lacks its stamps', () => {
  const elements = { rsnodeStampsBanner: element(), rsnodeStampsBannerText: element(), rsnodeStampsFinish: element() };
  const context = { state: { connected: true, port: {} }, rsnodeView: 'manage', rsnodeDeviceStamps: null,
    document: { getElementById: id => elements[id] } };
  const { syncStampsBanner } = pageFunctions(['syncStampsBanner'], context);
  const shown = () => [elements.rsnodeStampsBanner.hidden, elements.rsnodeStampsFinish.hidden];
  for (const stamps of [null, { state: 'ready' }, { state: 'old' }, { state: null }]) {
    context.rsnodeDeviceStamps = stamps;
    syncStampsBanner();
    assert.equal(elements.rsnodeStampsBanner.hidden, true, JSON.stringify(stamps));
  }
  context.rsnodeDeviceStamps = { state: 'finding' };
  syncStampsBanner();
  assert.deepEqual(shown(), [false, true]);
  assert.match(elements.rsnodeStampsBannerText.textContent, /^Finishing this node’s setup/);
  context.rsnodeDeviceStamps = { state: 'self' };
  syncStampsBanner();
  assert.deepEqual(shown(), [false, false]);
  assert.equal(elements.rsnodeStampsBannerText.textContent, 'This node doesn’t have its Reticulum 1.6.1 stamps yet.');
  // Never on the install view, and never before a port is chosen.
  Object.assign(context, { rsnodeView: 'install' });
  syncStampsBanner();
  assert.equal(elements.rsnodeStampsBanner.hidden, true);
  Object.assign(context, { rsnodeView: 'manage', state: { connected: false, port: null } });
  syncStampsBanner();
  assert.equal(elements.rsnodeStampsBanner.hidden, true);
});

function finishPage(overrides = {}) {
  const elements = { rsnodeFinishSkip: element(), progressStage: element(), progressHint: element() };
  const log = [], progress = [], closed = [];
  const session = { id: 'session' };
  const context = {
    document: { getElementById: id => elements[id] },
    rsnodeFinishSkip: null, SKIPPED: {}, RNODE_REPAIR_SETTLE_MS: 0, RSNODE_CHECK_MS: 10,
    RSNODE_IDENTITY_TRIES: 5, RSNODE_IDENTITY_WAIT_MS: 2000, sleepMs: async () => {},
    refreshRnodePortAfterReboot: async () => {},
    rsnodeOtherPorts: async () => [],
    openRnodeSerialPort: async () => ({ close: async () => {} }),
    createRnodeSession: () => session,
    waitForRsnode: async () => true,
    prepareRsnodeStamps: async () => ({ state: null, job: null }),
    finishRsnodeStamps: async () => 'ready',
    closeRnodeSession: async value => { closed.push(value); },
    ...overrides
  };
  const page = pageFunctions(['setInstallStage', 'finishRsnodeInstall'], context);
  return { page, context, elements, log, progress, closed,
    run: () => page.finishRsnodeInstall((text, cls) => log.push(text), (pct, text) => progress.push(text)) };
}

test('after writing, the new rsNode is checked over USB and its stamps saved when it has an identity', async () => {
  let finished = 0;
  const job = { cancel() { throw new Error('a finished job is not cancelled'); } };
  const finish = finishPage({ prepareRsnodeStamps: async () => ({ state: 'finding', job }),
    finishRsnodeStamps: async () => { finished++; return 'ready'; } });
  assert.equal(await finish.run(), 'running');
  assert.equal(finished, 1);
  assert.deepEqual(finish.log, ['rsnode: running']);
  assert.equal(finish.elements.progressStage.textContent, 'Step 2 of 2 · Finishing setup');
  assert.equal(finish.elements.progressHint.textContent, 'Keep USB connected for a few more seconds while setup finishes on your board.');
  // Skip is offered only while the step runs, and the port is let go.
  assert.equal(finish.elements.rsnodeFinishSkip.hidden, true);
  assert.equal(finish.context.rsnodeFinishSkip, null);
  assert.deepEqual(finish.closed, [{ id: 'session' }]);

  // Firmware that makes no identity at first boot: nothing to find, and the node is still confirmed running.
  let asked = 0;
  const old = finishPage({ prepareRsnodeStamps: async () => { asked++; return { state: null, job: null }; } });
  assert.equal(await old.run(), 'running');
  assert.equal(asked, 5);

  // A new node makes its identity a few seconds after starting: the step waits for it, then saves its stamps.
  let tries = 0, saved = 0;
  const fresh = finishPage({
    prepareRsnodeStamps: async () => ++tries < 3 ? { state: null, job: null } : { state: 'finding', job: { cancel() {} } },
    finishRsnodeStamps: async () => { saved++; return 'ready'; }
  });
  assert.equal(await fresh.run(), 'running');
  assert.deepEqual([tries, saved], [3, 1]);
});

test('saving managers finds the stamps of a node that has its identity, and the Repeater card needs an Owner', () => {
  const owner = extract('runRsnodeOwnerTask');
  assert.match(owner, /if \(!read && identity && identity\.present\) await saveRsnodeStampsNow\(session, ui\);/);
  assert.match(extract('runRsnodeRepeaterTask'), /var carded = !!\(owner && identity && identity\.present\);/);
  // A board installed from its drive is connected afterwards to finish its setup here.
  assert.match(html, /id="rsnodeUf2Finish">Connect to finish setup/);
});

test('Skip for now and a quiet node both end the step without failing the install', async () => {
  let cancelled = 0;
  const waiting = finishPage({ waitForRsnode: () => new Promise(() => {}) });
  const run = waiting.run();
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(waiting.elements.rsnodeFinishSkip.hidden, false);
  waiting.context.rsnodeFinishSkip();
  assert.equal(await run, 'skipped');
  assert.deepEqual(waiting.closed, [{ id: 'session' }]);

  const searching = finishPage({ prepareRsnodeStamps: async () => ({ state: 'finding', job: { cancel() { cancelled++; } } }),
    finishRsnodeStamps: () => new Promise(() => {}) });
  const search = searching.run();
  await new Promise(resolve => setTimeout(resolve, 5));
  searching.context.rsnodeFinishSkip();
  assert.equal(await search, 'skipped');
  assert.equal(cancelled, 1);

  const quiet = finishPage({ waitForRsnode: async () => false });
  assert.equal(await quiet.run(), 'quiet');
  assert.deepEqual(quiet.log, ['rsnode: no answer over USB yet']);

  const broken = finishPage({ openRnodeSerialPort: async () => { throw new Error('Serial port unavailable'); } });
  assert.equal(await broken.run(), 'quiet');
  assert.deepEqual(broken.closed, []);
});

test('the rsNode guide page loads its unlock script and its page extras', () => {
  const guide = readFileSync(new URL('../rsnode.html', import.meta.url), 'utf8');
  const scripts = [...guide.matchAll(/<script src="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(scripts.filter(src => src.includes('rsnode-guide')),
    ['/assets/site/rsnode-guide.js', '/assets/site/rsnode-guide-ui.js']);
  const loader = readFileSync(new URL('../assets/site/rsnode-guide.js', import.meta.url), 'utf8');
  assert.match(loader, /\/api\/rsnode-beta\?action=/);
  assert.match(loader, /dispatchEvent\(new Event\('rs:content'\)\)/);
  for (const [, id] of loader.matchAll(/getElementById\('([^']+)'\)/g)) assert.ok(guide.includes(`id="${id}"`), id);
});
