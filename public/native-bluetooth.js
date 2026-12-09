import { setSetting, control, requestState } from './protocol.js';

// The Windows process owns GATT. Page reloads and tray visibility do not own its lifetime.
export class NativeSoundbar extends EventTarget {
  status = 'disconnected';
  state = {};
  logs = [];
  lastReport = null;
  sessionId = null;
  pickerOpen = false;
  restoring = false;
  wanted = false;
  info = { autoReconnect: false, transport: 'Windows native GATT' };
  queue = Promise.resolve();
  ticket = 0;
  revision = -1;
  instanceId = null;
  retiredInstances = new Set();
  constructor(host) {
    super();
    this.host = host;
    this.ready = this.fetch('/bluetooth-state')
      .then((value) => this.apply(value))
      .catch((error) => {
        this.info.error = error.message;
      });
    // initialize() reports the error after event listeners are installed.
    this.ready.catch(() => {});
  }
  get remembers() {
    return true;
  }
  get auto() {
    return this.info.autoReconnect === true;
  }
  get saved() {
    return this.info.savedId ? { id: this.info.savedId, name: this.info.rememberedName } : null;
  }
  emit(name) {
    this.dispatchEvent(new Event(name));
  }
  async fetch(path, body) {
    const response = await fetch(path, {
      method: body ? 'POST' : 'GET',
      headers: {
        'X-App-Token': this.host.bluetoothToken,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(
        body?.action === 'connect'
          ? 40000
          : path === '/bluetooth-devices'
            ? 12000
            : path === '/bluetooth-state'
              ? 15000
              : 10000,
      ),
    });
    const value = await response.json();
    if (!response.ok) throw new Error(value.error || 'Windows Bluetooth is unavailable.');
    return value;
  }
  apply(value) {
    if (value.instanceId !== this.instanceId) {
      if (this.retiredInstances.has(value.instanceId)) return;
      if (this.instanceId) this.retiredInstances.add(this.instanceId);
      this.instanceId = value.instanceId;
      this.revision = -1;
    }
    if (value.revision < this.revision) return;
    this.revision = value.revision;
    const previous = this.status;
    this.status = value.status;
    this.state = value.state || {};
    this.info = value.info;
    this.logs = value.logs || [];
    this.lastReport = value.lastReport;
    this.sessionId = value.sessionId;
    if (previous !== this.status) this.emit('status');
    this.emit('state');
    this.emit('log');
    this.emit('connection');
    if (this.status === 'disconnected') this.schedule();
    else {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }
  async start() {
    await this.ready;
    this.pollTimer = setInterval(() => this.poll(), 500);
    this.wanted = this.auto || this.status === 'connected';
    if (this.auto && this.saved && this.status === 'disconnected') this.schedule();
    this.emit('connection');
  }
  async poll() {
    if (this.polling) return;
    this.polling = true;
    const ticket = this.ticket;
    try {
      const value = await this.fetch('/bluetooth-state');
      if (ticket === this.ticket && !this.disconnecting) this.apply(value);
    } catch (error) {
      if (ticket !== this.ticket || this.disconnecting) return;
      this.status = 'disconnected';
      this.state = {};
      this.sessionId = null;
      this.info = { ...this.info, error: error.message };
      this.emit('status');
      this.emit('state');
      this.emit('connection');
    } finally {
      this.polling = false;
    }
  }
  schedule() {
    if (this.retryTimer || !this.wanted || !this.auto || !this.saved || this.connecting || this.pickerOpen)
      return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.connect({ automatic: true }).catch(() => this.schedule());
    }, 3000);
  }
  async connect({ forcePicker = false, automatic = false } = {}) {
    await this.ready;
    if (forcePicker) await this.disconnect();
    const ticket = ++this.ticket;
    clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.wanted = true;
    let deviceId;
    if (forcePicker || !this.saved) {
      try {
        deviceId = await this.select();
      } catch (error) {
        this.wanted = false;
        throw error;
      }
      if (ticket !== this.ticket) return;
    }
    this.connecting = true;
    this.restoring = automatic;
    this.status = automatic ? 'reconnecting' : 'connecting';
    this.emit('status');
    try {
      const snapshot = await this.fetch('/bluetooth-command', {
        action: 'connect',
        ...(deviceId ? { deviceId } : {}),
      });
      if (ticket === this.ticket) this.apply(snapshot);
    } catch (error) {
      if (ticket !== this.ticket) return;
      await this.poll();
      throw error;
    } finally {
      if (ticket === this.ticket) {
        this.connecting = false;
        this.restoring = false;
        this.emit('connection');
        if (this.status === 'disconnected') this.schedule();
      }
    }
  }
  disconnect() {
    ++this.ticket;
    this.wanted = false;
    this.connecting = false;
    this.restoring = false;
    clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.disconnecting = true;
    this.status = 'disconnected';
    this.state = {};
    this.sessionId = null;
    this.emit('status');
    this.emit('state');
    return this.fetch('/bluetooth-command', { action: 'disconnect' })
      .then((value) => this.apply(value))
      .catch((error) => {
        this.info = { ...this.info, error: error.message };
        this.emit('connection');
      })
      .finally(() => {
        this.disconnecting = false;
      });
  }
  async select() {
    const dialog = document.querySelector('#native-picker');
    const list = document.querySelector('#native-device-list');
    const status = document.querySelector('#native-scan-status');
    list.replaceChildren();
    status.textContent = 'Searching for soundbar controls...';
    this.pickerOpen = true;
    this.emit('picker');
    dialog.returnValue = '';
    dialog.showModal();
    const selection = new Promise((resolve, reject) => {
      dialog.addEventListener(
        'close',
        () => {
          this.pickerOpen = false;
          this.emit('picker');
          dialog.returnValue
            ? resolve(dialog.returnValue)
            : reject(new DOMException('No soundbar selected.', 'NotFoundError'));
        },
        { once: true },
      );
    });
    this.fetch('/bluetooth-devices')
      .then((devices) => {
        if (!dialog.open) return;
        status.textContent = devices.length
          ? 'Select your soundbar.'
          : 'No S55H control device found. You can close this and try Connect again.';
        for (const device of devices) {
          const button = document.createElement('button');
          button.className = 'native-device';
          const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          icon.setAttribute('aria-hidden', 'true');
          const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
          use.setAttribute('href', '#i-bluetooth');
          icon.append(use);
          const text = document.createElement('span');
          const label = document.createElement('strong');
          label.textContent = device.name;
          const detail = document.createElement('small');
          detail.textContent = device.nearby ? 'Nearby control device' : 'Saved soundbar';
          text.append(label, detail);
          button.append(icon, text);
          button.addEventListener('click', () => dialog.close(device.id));
          list.append(button);
        }
      })
      .catch((error) => {
        if (dialog.open) status.textContent = error.message;
      });
    return selection;
  }
  write(packet) {
    const sessionId = this.sessionId;
    const operation = this.queue
      .catch(() => {})
      .then(async () => {
        if (!sessionId || sessionId !== this.sessionId || this.status !== 'connected')
          throw new Error('The control session changed. Reconnect before sending commands.');
        this.apply(
          await this.fetch('/bluetooth-command', { action: 'write', packet: [...packet], sessionId }),
        );
      });
    this.queue = operation;
    return operation;
  }
  async setting(name, value) {
    await this.write(setSetting(name, value));
    if (this.status === 'connected') await this.refresh();
  }
  async control(name) {
    await this.write(control(name));
    if (this.status === 'connected') await this.refresh();
  }
  refresh() {
    return this.write(requestState());
  }
  async request(action, body = {}) {
    if (action === 'forget') {
      await this.disconnect();
      this.apply(await this.fetch('/bluetooth-command', { action: 'forget' }));
    } else if (action === 'preferences') {
      this.apply(
        await this.fetch('/bluetooth-command', {
          action: 'preferences',
          autoReconnect: body.autoReconnect === true,
        }),
      );
      if (this.auto) {
        this.wanted = true;
        this.schedule();
      } else {
        clearTimeout(this.retryTimer);
        this.retryTimer = null;
        if (this.restoring || this.status === 'reconnecting') await this.disconnect();
      }
    } else throw new Error('Unknown connection option.');
  }
  stop() {
    clearInterval(this.pollTimer);
    clearTimeout(this.retryTimer);
  }
  diagnostics() {
    return {
      app: 'tcl-soundbar-control',
      version: this.host.version,
      transport: 'Windows native GATT',
      status: this.status,
      state: this.state,
      lastReport: this.lastReport,
      logs: this.logs,
    };
  }
}
