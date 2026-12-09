import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NativeSoundbar } from '../public/native-bluetooth.js';
const host = { bluetoothToken: 'private-test', version: '1.1.0' };
const snapshot = (revision = 1, sessionId = 'a'.repeat(32), volume = 24, instanceId = 'one') => ({
  revision,
  instanceId,
  status: sessionId ? 'connected' : 'disconnected',
  state: sessionId ? { volume, source: 3 } : {},
  sessionId,
  logs: [],
  lastReport: null,
  info: { savedId: 'ABCDEF0123456789', rememberedName: 'tcl_S55H_TEST', autoReconnect: false, error: '' },
});
function fixture(handler) {
  const old = globalThis.fetch;
  globalThis.fetch = async (path, options) => ({ ok: true, json: async () => handler(path, options) });
  return () => {
    globalThis.fetch = old;
  };
}
test('native snapshots cannot flash back to older values or a retired helper instance', async () => {
  const restore = fixture(() => snapshot());
  const remote = new NativeSoundbar(host);
  try {
    await remote.ready;
    remote.apply(snapshot(5, 'a'.repeat(32), 28));
    remote.apply(snapshot(4, 'a'.repeat(32), 24));
    assert.equal(remote.state.volume, 28);
    remote.apply(snapshot(1, 'b'.repeat(32), 29, 'two'));
    remote.apply(snapshot(100, 'a'.repeat(32), 24));
    assert.equal(remote.state.volume, 29);
    assert.equal(remote.instanceId, 'two');
  } finally {
    remote.stop();
    restore();
  }
});
test('native page shutdown preserves the process-owned Bluetooth connection', async () => {
  const calls = [];
  const restore = fixture((path, options) => {
    calls.push({ path, options });
    return snapshot();
  });
  const remote = new NativeSoundbar(host);
  try {
    await remote.ready;
    remote.stop();
    assert.equal(remote.status, 'connected');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].options.headers['X-App-Token'], 'private-test');
  } finally {
    restore();
  }
});
test('queued native commands cannot run on a replacement session and failed writes are not retried', async () => {
  let release;
  let writes = 0;
  const restore = fixture(async (path, options) => {
    if (path === '/bluetooth-state') return snapshot();
    writes++;
    await new Promise((resolve) => {
      release = resolve;
    });
    return snapshot(2);
  });
  const remote = new NativeSoundbar(host);
  try {
    await remote.ready;
    const first = remote.write(Uint8Array.from([82, 67, 1, 5, 0, 7, 0, 6, 0, 1, 0, 0, 0, 0]));
    const second = remote.write(Uint8Array.from([82, 67, 1, 5, 0, 7, 0, 6, 0, 1, 0, 0, 0, 0]));
    const rejected = assert.rejects(second, /session changed/);
    await new Promise((resolve) => setImmediate(resolve));
    remote.apply(snapshot(10, 'b'.repeat(32), 25));
    release();
    await first;
    await rejected;
    assert.equal(writes, 1);
    assert.equal(remote.state.volume, 25);
  } finally {
    remote.stop();
    restore();
  }
});
