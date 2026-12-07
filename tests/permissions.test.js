'use strict';
// M1: deny-by-default permissions on every session, spellchecker off everywhere.
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../src/main/permissions');
const { BLOCKED_DICTIONARY_URL } = require('../src/main/context-menu');

function fakeSession() {
  const s = { calls: {} };
  for (const m of ['setPermissionRequestHandler', 'setPermissionCheckHandler', 'setDevicePermissionHandler', 'setSpellCheckerEnabled', 'setSpellCheckerDictionaryDownloadURL']) {
    s[m] = (v) => { s.calls[m] = v; };
  }
  return s;
}
const page = 'file:///app/src/renderer/panel/index.html';
const wc = { isDestroyed: () => false, getURL: () => page };
const ask = (ses, perm, url = page) => new Promise((r) => ses.calls.setPermissionRequestHandler(wc, perm, r, { requestingUrl: url }));

test('default session: only fullscreen; geolocation, camera, mic, clipboard-read, notifications, midi refused', async () => {
  const ses = fakeSession();
  P.harden(ses, 'default');
  assert.equal(await ask(ses, 'fullscreen'), true);
  for (const perm of ['geolocation', 'media', 'display-capture', 'clipboard-read', 'clipboard-sanitized-write', 'notifications', 'midi', 'midiSysex', 'openExternal', 'pointerLock', 'idle-detection', 'unknown']) {
    assert.equal(await ask(ses, perm), false, perm);
    assert.equal(ses.calls.setPermissionCheckHandler(wc, perm, 'file:///', { requestingUrl: page }), false, `check ${perm}`);
  }
  assert.equal(ses.calls.setDevicePermissionHandler({ deviceType: 'usb' }), false);
  assert.equal(ses.calls.setSpellCheckerEnabled, false);
  assert.equal(ses.calls.setSpellCheckerDictionaryDownloadURL, BLOCKED_DICTIONARY_URL);
});

test('recorder / shot sessions: only screen capture, and only for our file:// pages', async () => {
  for (const kind of ['recorder', 'shot']) {
    const ses = fakeSession();
    P.harden(ses, kind);
    assert.equal(await ask(ses, 'media'), true);
    assert.equal(await ask(ses, 'display-capture'), true);
    assert.equal(await ask(ses, 'media', 'https://example.com/'), false, 'not from a remote page');
    assert.equal(await ask(ses, 'geolocation'), false);
    assert.equal(await ask(ses, 'fullscreen'), false);
    assert.equal(ses.calls.setSpellCheckerEnabled, false);
  }
});

test('any other session gets nothing', async () => {
  const ses = fakeSession();
  P.harden(ses, 'other');
  for (const perm of ['fullscreen', 'media', 'geolocation']) assert.equal(await ask(ses, perm), false);
});

// A stand-in webContents: records the handlers, and fires an event the way Electron does.
function fakeWebContents() {
  const handlers = {};
  return {
    handlers,
    on: (ev, fn) => { (handlers[ev] = handlers[ev] || []).push(fn); },
    setWindowOpenHandler: (fn) => { handlers.windowOpen = fn; },
    fire(ev, props = {}) {
      const e = { ...props, prevented: false, preventDefault() { this.prevented = true; } };
      for (const fn of handlers[ev] || []) fn(e);
      return e.prevented;
    },
  };
}

test('guardWebContents: no navigation, redirect, frame navigation, webview or new window', () => {
  const wc = fakeWebContents();
  P.guardWebContents(wc);
  assert.equal(wc.fire('will-navigate', { url: 'https://example.com/' }), true);
  assert.equal(wc.fire('will-redirect', { url: 'https://example.com/' }), true);
  assert.equal(wc.fire('will-frame-navigate', { url: 'https://example.com/', isMainFrame: false }), true, 'a frame inside the page');
  assert.equal(wc.fire('will-frame-navigate', { url: 'https://example.com/', isMainFrame: true }), false, 'main frame: will-navigate decides');
  assert.equal(wc.fire('will-attach-webview'), true);
  assert.deepEqual(wc.handlers.windowOpen({ url: 'https://example.com/' }), { action: 'deny' });
});

test('guardAllWebContents guards every webContents created later, not only our windows', () => {
  let created;
  const app = { on: (ev, fn) => { assert.equal(ev, 'web-contents-created'); created = fn; } };
  P.guardAllWebContents(app);
  const wc = fakeWebContents();
  created({}, wc);
  assert.equal(wc.fire('will-navigate', { url: 'file:///elsewhere.html' }), true);
  assert.equal(wc.fire('will-redirect', { url: 'https://example.com/' }), true);
  assert.deepEqual(wc.handlers.windowOpen({ url: 'https://example.com/' }), { action: 'deny' });
});

test('hardenAll covers default, recorder, shot and sessions created later', () => {
  const made = {};
  const session = { defaultSession: fakeSession(), fromPartition: (p) => (made[p] = made[p] || fakeSession()) };
  let created;
  const app = { on: (ev, fn) => { assert.equal(ev, 'session-created'); created = fn; } };
  P.hardenAll({ app, session });
  for (const s of [session.defaultSession, made.recorder, made.shot]) assert.ok(s.calls.setPermissionRequestHandler);
  const later = fakeSession();
  created(later);
  assert.equal(later.calls.setSpellCheckerEnabled, false);
  created(made.recorder); // already hardened: kept as 'recorder', not downgraded
  assert.equal(P.allowed('recorder', 'media', page), true);
});
