import {
  UUID,
  S55H_PRODUCT_KEYS,
  requestIdentity,
  decodeIdentity,
  FrameStream,
  decodeState,
  requestState,
  requestVersion,
  setSetting,
  control,
  hex,
} from './protocol.js';

const pause = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
export class Soundbar extends EventTarget {
  device = null;
  writer = null;
  notify = null;
  notifyListener = null;
  pickerOpen = false;
  stream = new FrameStream();
  state = {};
  status = 'disconnected';
  queue = Promise.resolve();
  session = 0;
  logs = [];
  lastReport = null;

  emit(name, detail) {
    this.dispatchEvent(new CustomEvent(name, { detail }));
  }
  log(direction, message) {
    this.logs.push({ time: new Date().toISOString(), direction, message });
    if (this.logs.length > 300) this.logs.shift();
    this.emit('log', this.logs);
  }
  setStatus(status) {
    this.status = status;
    this.emit('status', status);
  }
  reset() {
    this.session++;
    this.writer = null;
    if (this.notify)
      this.notify.removeEventListener('characteristicvaluechanged', this.notifyListener ?? this.onNotify);
    this.notify = null;
    this.notifyListener = null;
    this.stream.reset();
    this.state = {};
    this.lastReport = null;
    this.queue = Promise.resolve();
    this.emit('state', this.state);
  }
  onDisconnected = () => {
    this.reset();
    this.setStatus('disconnected');
    this.log('info', 'Disconnected. Reconnect to send more commands.');
  };
  onNotify = (event) => {
    this.log('rx', hex(event.target.value));
    for (const packet of this.stream.push(event.target.value)) {
      const identity = decodeIdentity(packet);
      if (identity !== null) this.emit('identity', identity);
      const update = decodeState(packet);
      if (!Object.keys(update).length) continue;
      this.lastReport = new Date().toISOString();
      Object.assign(this.state, update);
      this.emit('state', this.state);
    }
  };

  async connect({ showAll = false, device: knownDevice = null } = {}) {
    if (!['disconnected', 'reconnecting'].includes(this.status)) return;
    if (!globalThis.isSecureContext) throw new Error('Open this app at http://localhost:4173 or over HTTPS.');
    if (!navigator.bluetooth) throw new Error('Use Chrome or Edge on Windows with Bluetooth turned on.');
    // requestDevice is intentionally the first awaited browser operation: it needs the click gesture.
    let device = knownDevice;
    if (!device) {
      this.pickerOpen = true;
      this.emit('picker');
      try {
        device = await navigator.bluetooth.requestDevice({
          ...(showAll
            ? { acceptAllDevices: true }
            : { filters: [{ namePrefix: 'tcl_' }, { namePrefix: 'TCL' }, { services: [UUID.advertised] }] }),
          optionalServices: [...UUID.services, UUID.advertised],
        });
      } finally {
        this.pickerOpen = false;
        this.emit('picker');
      }
    }
    const unnamed = !device.name || /^(?:unknown(?: device)?|<unknown>)$/i.test(device.name.trim());
    if (!unnamed && !/s55h/i.test(device.name)) {
      throw new Error(
        'This app is limited to the S55H. Choose its control device, or an unnamed device only after identifying it.',
      );
    }
    if (!device.gatt) throw new Error('This device does not offer a Bluetooth LE connection.');
    if (this.device) this.device.removeEventListener('gattserverdisconnected', this.onDisconnected);
    this.reset();
    const session = this.session;
    this.device = device;
    device.addEventListener('gattserverdisconnected', this.onDisconnected);
    this.setStatus('connecting');
    this.log('info', 'Opening S55H Bluetooth control connection.');
    try {
      const server = await device.gatt.connect();
      const requireSession = () => {
        if (session !== this.session) throw new Error('Connection was cancelled.');
      };
      requireSession();
      let selected = null;
      for (const uuid of UUID.services) {
        try {
          const service = await server.getPrimaryService(uuid);
          requireSession();
          const writer = await service.getCharacteristic(UUID.write);
          requireSession();
          const notify = await service.getCharacteristic(UUID.notify);
          requireSession();
          if (!writer.properties.write && !writer.properties.writeWithoutResponse)
            throw new Error('Control characteristic is not writable');
          const listener = (event) => {
            if (session === this.session) this.onNotify(event);
          };
          notify.addEventListener('characteristicvaluechanged', listener);
          try {
            await notify.startNotifications();
            requireSession();
          } catch (error) {
            notify.removeEventListener('characteristicvaluechanged', listener);
            throw error;
          }
          selected = { writer, notify, listener, uuid };
          break;
        } catch (error) {
          if (session !== this.session) throw error;
          this.log('info', 'Service ' + uuid + ': ' + error.message);
        }
      }
      if (!selected)
        throw new Error(
          'S55H control service was not found. Close TCL Home on your phone and reconnect. Export diagnostics if this persists.',
        );
      if (session !== this.session || !server.connected) {
        selected.notify.removeEventListener('characteristicvaluechanged', selected.listener);
        throw new Error('The soundbar disconnected during setup.');
      }
      this.writer = selected.writer;
      this.notify = selected.notify;
      this.notifyListener = selected.listener;
      this.log('info', 'Control service ready: ' + selected.uuid);
      if (unnamed) {
        this.setStatus('identifying');
        this.log('info', 'Checking the unnamed device with a read-only TCL product query.');
        await this.identify();
      }
      this.setStatus('connected');
      await this.refresh();
      await this.write(requestVersion());
    } catch (error) {
      // A cancelled attempt must not tear down a newer connection to the same device.
      if (session === this.session) {
        device.gatt.disconnect();
        if (this.status !== 'disconnected') this.onDisconnected();
      } else if (device !== this.device) device.gatt.disconnect();
      throw error;
    }
  }
  identify() {
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer);
        this.removeEventListener('identity', received);
        this.removeEventListener('status', statusChanged);
      };
      const fail = (error) => {
        cleanup();
        reject(error);
      };
      const received = (event) => {
        if (S55H_PRODUCT_KEYS.includes(event.detail)) {
          cleanup();
          this.log('info', 'Device identified as a supported S55H.');
          resolve();
        } else {
          fail(new Error('This unnamed device did not identify as an S55H. No settings were sent.'));
        }
      };
      const statusChanged = (event) => {
        if (event.detail === 'disconnected') fail(new Error('Device disconnected during identification.'));
      };
      const timer = setTimeout(
        () => fail(new Error('Could not verify this unnamed device as an S55H. No settings were sent.')),
        5000,
      );
      this.addEventListener('identity', received);
      this.addEventListener('status', statusChanged);
      const packet = requestIdentity();
      this.log('tx', hex(packet));
      Promise.resolve()
        .then(() =>
          this.writer.properties.write
            ? this.writer.writeValueWithResponse(packet)
            : this.writer.writeValueWithoutResponse(packet),
        )
        .catch(fail);
    });
  }
  disconnect() {
    this.device?.gatt?.disconnect();
    if (this.status !== 'disconnected') this.onDisconnected();
  }
  write(packet) {
    if (this.status !== 'connected' || !this.writer || !this.device?.gatt?.connected)
      return Promise.reject(new Error('Connect your soundbar first.'));
    const session = this.session;
    const writer = this.writer;
    const operation = this.queue
      .catch(() => {})
      .then(async () => {
        if (session !== this.session || !this.device?.gatt?.connected)
          throw new Error('Connection changed. The queued command was cancelled.');
        this.log('tx', hex(packet));
        try {
          if (writer.properties.write) await writer.writeValueWithResponse(packet);
          else await writer.writeValueWithoutResponse(packet);
        } catch (error) {
          this.log('error', 'Write failed: ' + error.message);
          // Never retry a toggle or playback command automatically.
          this.disconnect({ unexpected: true });
          throw error;
        }
        await pause(150);
      });
    this.queue = operation;
    return operation;
  }
  async setting(name, value) {
    await this.write(setSetting(name, value));
    await this.refresh();
  }
  async control(name) {
    await this.write(control(name));
    if (this.status === 'connected') await this.refresh();
  }
  refresh() {
    return this.write(requestState());
  }
  diagnostics() {
    return {
      app: 'tcl-soundbar-control',
      version: '0.2.1',
      status: this.status,
      browser: navigator.userAgent,
      bluetoothAvailable: Boolean(navigator.bluetooth),
      state: this.state,
      lastReport: this.lastReport,
      logs: this.logs,
    };
  }
}
