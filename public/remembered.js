import { Soundbar } from './bluetooth.js';

const missingCachedDevice = (error) =>
  error?.name === 'NetworkError' && /Bluetooth Device is no longer in range\.?$/i.test(error.message);

const transientSetupFailure = (error) =>
  (error?.name === 'NetworkError' &&
    /Connection attempt failed|GATT Server is disconnected|Connection failed for unknown reason|Unknown error when connecting/i.test(
      error.message,
    )) ||
  error?.message === 'The soundbar disconnected during setup.';

export function connectionMessage(error) {
  return missingCachedDevice(error)
    ? "Can't reach the soundbar's control connection. Bluetooth audio can still work."
    : transientSetupFailure(error)
      ? "Couldn't open the soundbar's control connection. Try Select soundbar."
      : error.message;
}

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
  setupAttempt = 0;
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
    this.setupAttempt = attempt;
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
        // Background retries wait for an advertisement to avoid repeatedly probing an absent bar.
        // An explicit Connect must try the permitted device even if scanning is not reporting it.
        if (options.automatic) await this.nearby(device);
        if (attempt !== this.attempt || !this.wanted) return;
      }
      let discoveryRefreshed = false;
      for (let number = 1; ; number++) {
        try {
          await super.connect({ ...options, device });
          break;
        } catch (error) {
          if (attempt !== this.attempt || !this.wanted) throw error;
          // Reuse a device selected during the first attempt; never reopen its picker on retry.
          device ||= this.device;
          if (!device || options.automatic || number >= 3) throw error;
          const refreshDiscovery =
            missingCachedDevice(error) &&
            !discoveryRefreshed &&
            typeof device.watchAdvertisements === 'function';
          if (!refreshDiscovery && !transientSetupFailure(error)) throw error;
          this.log('error', error.name + ': ' + error.message);
          this.setStatus('reconnecting');
          if (refreshDiscovery) {
            discoveryRefreshed = true;
            this.log('info', 'Refreshing discovery for the saved control device before one retry.');
            await this.nearby(device);
          } else {
            this.log('info', 'Retrying Windows control setup (' + (number + 1) + '/3).');
            await this.waitToRetry(number * 1500);
          }
          if (attempt !== this.attempt || !this.wanted) return;
        }
      }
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
      this.log('error', 'Connect: ' + error.name + ': ' + error.message);
      this.connectionError =
        error.name === 'NotFoundError'
          ? 'No device selected. Click Connect soundbar when you are ready.'
          : connectionMessage(error);
      this.emit('connection');
      if (!this.auto && this.status === 'reconnecting') this.setStatus('disconnected');
      throw error;
    } finally {
      if (this.setupAttempt === attempt) {
        this.setupAttempt = 0;
        if (this.status !== 'connected') this.schedule();
      }
    }
  }
  waitToRetry(milliseconds) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.cancelWait = null;
        resolve();
      }, milliseconds);
      this.cancelWait = () => {
        clearTimeout(timer);
        this.cancelWait = null;
        reject(new DOMException('Connection cancelled.', 'AbortError'));
      };
    });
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
        () =>
          finish(
            new Error("Can't discover the soundbar's control connection. Bluetooth audio can still work."),
          ),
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
    if (this.setupAttempt || this.pickerOnly || !this.wanted || !this.auto || !this.saved || !this.remembers)
      return;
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
      this.cancelWait?.();
      this.setupAttempt = 0;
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
