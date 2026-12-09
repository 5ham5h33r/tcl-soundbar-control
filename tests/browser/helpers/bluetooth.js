export async function mockBluetooth(
  page,
  { failure = false, noReports = false, remembered = false, autoReconnect = false } = {},
) {
  await page.addInitScript(
    ({ failure, noReports, remembered, autoReconnect }) => {
      if (remembered && localStorage.getItem('soundbar-reconnect-opt-in') === null)
        localStorage.setItem('soundbar-reconnect-opt-in', String(autoReconnect));
      window.testWrites = [];
      window.testPickerCount = 0;
      window.testConnectCount = 0;
      let state = {
        volume: 24,
        source: 1,
        bass: 0,
        treble: 0,
        power: 1,
        mute: 0,
        eq: 6,
        dts: 1,
        night: 0,
        surround: 1,
        dialogue: 0,
        profile: 0,
        playing: 0,
      };
      const notify = new EventTarget();
      notify.startNotifications = async () => notify;
      const packet = () => {
        const raw = new Uint8Array(38);
        raw.set([82, 67, 1, 5, 0, 0, 0, 30, 0, 1]);
        const offsets = {
          volume: 10,
          profile: 11,
          bass: 12,
          treble: 13,
          power: 14,
          playing: 21,
          mute: 22,
          source: 23,
          eq: 25,
          dts: 26,
          night: 27,
          surround: 28,
          dialogue: 30,
        };
        for (const [name, offset] of Object.entries(offsets)) raw[offset] = state[name] & 255;
        raw[33] = 1;
        raw[35] = 1;
        raw[5] = raw.slice(6).reduce((a, b) => (a + b) % 256, 0);
        return raw;
      };
      const report = () => {
        if (noReports || window.testSuppressReports) return;
        const raw = packet();
        notify.value = new DataView(raw.buffer);
        notify.dispatchEvent(new Event('characteristicvaluechanged'));
      };
      window.reportTestState = (values = {}) => {
        Object.assign(state, values);
        report();
      };
      const commands = {
        2: 'volume',
        3: 'profile',
        4: 'bass',
        5: 'treble',
        14: 'mute',
        15: 'source',
        17: 'eq',
        18: 'dts',
        19: 'night',
        20: 'surround',
        22: 'dialogue',
      };
      const writer = {
        properties: { write: true },
        async writeValueWithResponse(bytes) {
          window.testWrites.push([...bytes]);
          if (failure || window.testWriteFailure) throw new Error('GATT write failed');
          const cmd = bytes[9];
          if (bytes[3] === 5) {
            setTimeout(report, 20);
            return;
          }
          if (window.testPendingWrite) await window.testPendingWrite;
          if (commands[cmd]) state[commands[cmd]] = bytes[11] > 127 ? bytes[11] - 256 : bytes[11];
          else if (cmd === 6) state.power = state.power ? 0 : 1;
          else if (cmd === 11) state.volume++;
          else if (cmd === 12) state.volume--;
          else if (cmd === 13) state.playing = state.playing ? 0 : 1;
        },
      };
      const device = new EventTarget();
      device.name = 'tcl_B14S55H0_TEST';
      device.id = 's55h-test-device';
      device.forget = async () => localStorage.removeItem('test-permission');
      device.watchAdvertisements = async ({ signal } = {}) => {
        if (window.testAdvertisingOff) return;
        const timer = setTimeout(() => device.dispatchEvent(new Event('advertisementreceived')), 10);
        signal?.addEventListener('abort', () => clearTimeout(timer), { once: true });
      };
      device.gatt = {
        connected: false,
        async connect() {
          window.testConnectCount++;
          if (window.testMissingCacheFailures > 0) {
            window.testMissingCacheFailures--;
            throw new DOMException('Bluetooth Device is no longer in range.', 'NetworkError');
          }
          if (window.testTransientConnectFailures > 0) {
            window.testTransientConnectFailures--;
            throw new DOMException('Connection Error: Connection attempt failed.', 'NetworkError');
          }
          const pending = window.testPendingConnection;
          if (pending) await pending;
          if (window.testConnectionFailure) throw new Error('Connection attempt failed');
          this.connected = true;
          return this;
        },
        disconnect() {
          if (this.connected) {
            this.connected = false;
            device.dispatchEvent(new Event('gattserverdisconnected'));
          }
        },
        async getPrimaryService() {
          if (window.testSetupDisconnectFailures > 0) {
            window.testSetupDisconnectFailures--;
            this.disconnect();
            throw new DOMException(
              'GATT Server is disconnected. Cannot retrieve services. (Re)connect first with `device.gatt.connect`.',
              'NetworkError',
            );
          }
          return {
            async getCharacteristic(id) {
              return id.includes('25e0') ? writer : notify;
            },
          };
        },
      };
      window.disconnectTestDevice = () => device.gatt.disconnect();
      Object.defineProperty(navigator, 'bluetooth', {
        configurable: true,
        value: {
          ...(remembered
            ? {
                async getDevices() {
                  return localStorage.getItem('test-permission') === 'granted' ? [device] : [];
                },
              }
            : {}),
          async requestDevice(options) {
            window.testPickerCount++;
            if (remembered) localStorage.setItem('test-permission', 'granted');
            window.testPickerOptions = options;
            return device;
          },
        },
      });
    },
    { failure, noReports, remembered, autoReconnect },
  );
}
