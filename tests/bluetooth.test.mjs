import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Soundbar } from '../public/bluetooth.js';
import { UUID, frame, hex } from '../public/protocol.js';

function fixture({ failFirstService = false, failWrite = false, name = 'tcl_B14S55H0_TEST' } = {}) {
  const writes = [];
  const notify = new EventTarget();
  notify.startNotifications = async () => notify;
  let active = 0,
    maxActive = 0;
  const writer = {
    properties: { write: true },
    async writeValueWithResponse(data) {
      active++;
      maxActive = Math.max(maxActive, active);
      try {
        if (failWrite) throw new Error('Simulated GATT failure');
        await new Promise((resolve) => setTimeout(resolve, 3));
        writes.push(hex(data));
      } finally {
        active--;
      }
    },
  };
  const device = new EventTarget();
  device.name = name;
  device.gatt = {
    connected: false,
    async connect() {
      this.connected = true;
      return this;
    },
    disconnect() {
      if (this.connected) {
        this.connected = false;
        device.dispatchEvent(new Event('gattserverdisconnected'));
      }
    },
    async getPrimaryService(uuid) {
      if (failFirstService && uuid === UUID.services[0]) throw new Error('Service missing');
      return {
        async getCharacteristic(id) {
          return id === UUID.write ? writer : notify;
        },
      };
    },
  };
  return {
    writes,
    device,
    notify,
    get maxActive() {
      return maxActive;
    },
  };
}
test('connection requests model services, falls back, and sends APK queries without changing settings', async () => {
  const f = fixture({ failFirstService: true });
  Object.defineProperty(globalThis, 'isSecureContext', { value: true, configurable: true });
  let options;
  Object.defineProperty(navigator, 'bluetooth', {
    value: {
      async requestDevice(input) {
        options = input;
        return f.device;
      },
    },
    configurable: true,
  });
  const remote = new Soundbar();
  await remote.connect();
  assert.equal(remote.status, 'connected');
  assert.deepEqual(options.optionalServices, [...UUID.services, UUID.advertised]);
  assert.deepEqual(f.writes, [
    '52 43 01 05 00 07 00 06 00 01 00 00 00 00',
    '52 43 01 01 00 1e 00 06 00 18 00 00 00 00',
  ]);
  assert.deepEqual(remote.state, {});
  remote.disconnect();
  assert.equal(remote.status, 'disconnected');
});
test('serializes GATT writes, decodes notifications, and clears stale state on disconnect', async () => {
  const f = fixture();
  Object.defineProperty(navigator, 'bluetooth', {
    value: {
      async requestDevice() {
        return f.device;
      },
    },
    configurable: true,
  });
  const remote = new Soundbar();
  await remote.connect();
  await Promise.all([remote.setting('source', 5), remote.setting('bass', -6)]);
  assert.equal(f.maxActive, 1);
  const packet = frame(0x91, [0, 5, 0, 0]);
  Object.defineProperty(f.notify, 'value', { value: new DataView(packet.buffer), configurable: true });
  f.notify.dispatchEvent(new Event('characteristicvaluechanged'));
  assert.equal(remote.state.source, 5);
  remote.disconnect();
  assert.deepEqual(remote.state, {});
  await assert.rejects(remote.setting('volume', 20), /Connect/);
});
test('does not retry failed or queued power toggles after disconnect', async () => {
  const f = fixture();
  const remote = new Soundbar();
  remote.device = f.device;
  f.device.gatt.connected = true;
  remote.writer = {
    properties: { write: true },
    async writeValueWithResponse() {
      throw new Error('Failed once');
    },
  };
  remote.status = 'connected';
  const first = remote.control('power');
  const queued = remote.control('power');
  await assert.rejects(first, /Failed once/);
  await assert.rejects(queued, /cancelled/);
  assert.equal(remote.logs.filter((log) => log.direction === 'tx').length, 1);
  assert.equal(remote.status, 'disconnected');
});
test('rejects unsupported models before opening a GATT connection', async () => {
  const f = fixture({ name: 'TCL Q85H' });
  Object.defineProperty(navigator, 'bluetooth', {
    value: {
      async requestDevice() {
        return f.device;
      },
    },
    configurable: true,
  });
  const remote = new Soundbar();
  await assert.rejects(remote.connect(), /limited to the S55H/);
  assert.equal(f.device.gatt.connected, false);
});

test('identifies an unnamed S55H before allowing controls', async () => {
  const f = fixture({ name: '' });
  Object.defineProperty(navigator, 'bluetooth', {
    value: {
      async requestDevice() {
        return f.device;
      },
    },
    configurable: true,
  });
  const remote = new Soundbar();
  const identityQuery = remote.identify.bind(remote);
  remote.identify = async () => {
    setTimeout(() => remote.emit('identity', 'AqtoOTu397QsVTgT'), 10);
    await identityQuery();
  };
  await remote.connect({ showAll: true });
  assert.equal(f.writes[0], '52 43 01 01 00 10 00 06 00 0a 00 00 00 00');
  assert.equal(remote.status, 'connected');
  remote.disconnect();
});
test('rejects an unnamed non-S55H after the read-only query with no setting writes', async () => {
  const f = fixture({ name: '' });
  Object.defineProperty(navigator, 'bluetooth', {
    value: {
      async requestDevice() {
        return f.device;
      },
    },
    configurable: true,
  });
  const remote = new Soundbar();
  const identityQuery = remote.identify.bind(remote);
  remote.identify = async () => {
    setTimeout(() => remote.emit('identity', 'another-model'), 10);
    await identityQuery();
  };
  await assert.rejects(remote.connect({ showAll: true }), /did not identify as an S55H/);
  assert.equal(f.writes.length, 1);
  assert.equal(remote.status, 'disconnected');
});

test('a late failure from a cancelled connection cannot disconnect a newer session', async () => {
  const f = fixture();
  Object.defineProperty(navigator, 'bluetooth', {
    configurable: true,
    value: { requestDevice: async () => f.device },
  });
  let rejectOld;
  let connects = 0;
  f.device.gatt.connect = async function () {
    if (++connects === 1)
      await new Promise((_, reject) => {
        rejectOld = reject;
      });
    this.connected = true;
    return this;
  };
  const remote = new Soundbar();
  const old = remote.connect();
  const oldRejected = assert.rejects(old, /Cancelled old request/);
  await new Promise(setImmediate);
  remote.disconnect();
  await remote.connect();
  rejectOld(new Error('Cancelled old request'));
  await oldRejected;
  assert.equal(remote.status, 'connected');
  assert.equal(f.device.gatt.connected, true);
  await remote.refresh();
  remote.disconnect();
});
