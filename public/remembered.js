import { Soundbar } from './bluetooth.js';

// Reuse the verified transport. Only permission lookup and reconnect scheduling are added.
export class RememberedSoundbar extends Soundbar {
  saved = null;
  auto = false;
  pickerOnly = false;
  wanted = false;
  retryTimer = null;
  retryDelay = 2000;
  attempt = 0;
  restoring = false;
  connectionError = '';
  constructor() {
    super();
    try {
      const value = JSON.parse(localStorage.getItem('soundbar-device') || 'null');
      if (value && typeof value.id === 'string' && typeof value.name === 'string') this.saved = value;
      this.auto = localStorage.getItem('soundbar-reconnect-opt-in') === 'true';
    } catch {
      /* Storage is optional. */
    }
    this.addEventListener('state', () => {
      if (
        this.remembers &&
        this.device?.id &&
        Number.isFinite(this.state.volume) &&
        Number.isFinite(this.state.source)
      ) {
        this.saved = { id: this.device.id, name: this.device.name || 'TCL S55H' };
        this.persist();
        this.connectionError = '';
        this.emit('connection');
      }
    });
    this.addEventListener('status', () => {
      // Remember the explicit browser choice, including a temporarily unavailable bar.
      if (
        this.status === 'connecting' &&
        this.remembers &&
        this.device?.id &&
        /S55H/i.test(this.device.name || '')
      ) {
        this.saved = { id: this.device.id, name: this.device.name };
        this.persist();
        this.emit('connection');
      }
      if (this.status === 'disconnected') this.schedule();
    });
  }
  get remembers() {
    return typeof navigator.bluetooth?.getDevices === 'function';
  }
  get info() {
    return {
      rememberedName: this.remembers ? this.saved?.name : undefined,
      autoReconnect: this.auto,
      error: this.connectionError,
    };
  }
  persist() {
    try {
      if (this.saved) localStorage.setItem('soundbar-device', JSON.stringify(this.saved));
      else localStorage.removeItem('soundbar-device');
      localStorage.setItem('soundbar-reconnect', String(this.auto));
      localStorage.setItem('soundbar-reconnect-opt-in', String(this.auto));
    } catch {
      this.connectionError = 'Connected, but this browser could not save your soundbar.';
    }
  }
  async start() {
    this.wanted = this.auto;
    if (this.remembers && this.auto && this.saved) await this.restore();
  }
  async connect(options = {}) {
    if (options.forcePicker) {
      this.disconnect();
      this.pickerOnly = true;
    } else {
      if (this.restoring && !options.automatic) return;
      this.pickerOnly = false;
    }
    clearTimeout(this.retryTimer);
    this.wanted = true;
    const attempt = ++this.attempt;
    try {
      let device;
      if (this.saved && this.remembers && !options.forcePicker) {
        this.setStatus('reconnecting');
        const permitted = await navigator.bluetooth.getDevices();
        if (attempt !== this.attempt || !this.wanted) return;
        device = permitted.find((item) => item.id === this.saved.id);
        if (!device) {
          this.saved = null;
          this.persist();
          this.wanted = false;
          this.setStatus('disconnected');
          this.emit('connection');
          throw new Error('Bluetooth permission was removed. Click Connect soundbar to choose it again.');
        }
        await this.nearby(device);
        if (attempt !== this.attempt || !this.wanted) return;
      }
      await super.connect({ ...options, device });
      this.retryDelay = 2000;
      this.pickerOnly = false;
      this.connectionError = '';
      this.emit('connection');
    } catch (error) {
      if (attempt !== this.attempt) return;
      if (options.forcePicker && error.name === 'NotFoundError') this.wanted = false;
      // A chosen device stays permitted even if its first GATT attempt fails.
      if (this.wanted && this.remembers && this.device?.id && /S55H/i.test(this.device.name || '')) {
        this.saved = { id: this.device.id, name: this.device.name };
        this.persist();
      }
      this.connectionError =
        error.name === 'NotFoundError'
          ? 'No device selected. Click Connect soundbar when you are ready.'
          : error.message;
      this.emit('connection');
      this.schedule();
      throw error;
    }
  }
  nearby(device) {
    if (typeof device.watchAdvertisements !== 'function') return Promise.resolve();
    this.log('info', 'Looking for a fresh advertisement from the remembered soundbar.');
    return new Promise((resolve, reject) => {
      let active = true;
      const controller = new AbortController();
      const finish = (error) => {
        if (!active) return;
        active = false;
        clearTimeout(timer);
        device.removeEventListener('advertisementreceived', received);
        controller.abort();
        this.cancelScan = null;
        error ? reject(error) : resolve();
      };
      const received = () => finish();
      const timer = setTimeout(
        () => finish(new Error('Soundbar not found yet. Keep it powered on and nearby.')),
        18000,
      );
      this.cancelScan = () => finish(new DOMException('Connection cancelled.', 'AbortError'));
      device.addEventListener('advertisementreceived', received);
      Promise.resolve(device.watchAdvertisements({ signal: controller.signal })).catch(finish);
    });
  }
  async restore() {
    if (this.restoring || this.pickerOnly || !this.wanted || !this.auto || !this.saved || !this.remembers)
      return;
    this.restoring = true;
    const attempt = this.attempt + 1;
    try {
      await this.connect({ automatic: true });
    } catch (error) {
      if (attempt !== this.attempt) return;
      this.log('error', 'Reconnect: ' + error.name + ': ' + error.message);
      this.connectionError = this.saved
        ? 'Reconnecting to your saved soundbar. Keep it powered on and nearby.'
        : error.message;
      this.emit('connection');
    } finally {
      if (attempt === this.attempt) {
        this.restoring = false;
        this.emit('connection');
        if (this.status !== 'connected') this.schedule();
      }
    }
  }
  schedule() {
    clearTimeout(this.retryTimer);
    if (this.pickerOnly || !this.wanted || !this.auto || !this.saved || !this.remembers) return;
    this.setStatusForRetry();
    this.retryTimer = setTimeout(() => {
      this.retryDelay = Math.min(this.retryDelay * 2, 30000);
      this.restore();
    }, this.retryDelay);
  }
  setStatusForRetry() {
    if (this.status !== 'reconnecting') this.setStatus('reconnecting');
    this.emit('connection');
  }
  disconnect({ unexpected = false } = {}) {
    if (!unexpected) {
      this.wanted = false;
      this.restoring = false;
      ++this.attempt;
      this.cancelScan?.();
      clearTimeout(this.retryTimer);
      this.connectionError = '';
    }
    super.disconnect();
    this.emit('connection');
  }
  stop() {
    this.disconnect();
  }
  async request(action, body = {}) {
    if (action === 'preferences') {
      this.auto = body.autoReconnect === true;
      if (this.auto) this.pickerOnly = false;
      if (!this.auto) {
        clearTimeout(this.retryTimer);
        if (this.restoring || this.status === 'reconnecting') this.disconnect();
      } else if (this.status === 'disconnected' && this.saved) {
        this.wanted = true;
        this.schedule();
      }
      this.persist();
    } else if (action === 'forget') {
      const savedId = this.saved?.id;
      let device = this.device;
      this.disconnect();
      this.saved = null;
      this.persist();
      if (!device && this.remembers && savedId)
        device = (await navigator.bluetooth.getDevices()).find((item) => item.id === savedId);
      if (device?.forget) await device.forget();
    } else throw new Error('Unknown connection option.');
    this.emit('connection');
  }
}
