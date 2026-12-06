import { setSetting, control, hex } from './protocol.js';
export class PreviewSoundbar extends EventTarget {
  status = 'connected';
  state = {
    volume: 24,
    source: 1,
    eq: 6,
    bass: 1,
    treble: 0,
    power: 1,
    mute: 0,
    dts: 1,
    night: 0,
    surround: 1,
    dialogue: 0,
    profile: 0,
    profiles: [true, false, true],
    playing: 0,
    version: 'Preview',
  };
  logs = [];
  lastReport = null;
  emit(name, detail) {
    this.dispatchEvent(new CustomEvent(name, { detail }));
  }
  async update() {
    this.lastReport = new Date().toISOString();
    this.emit('state', this.state);
  }
  async setting(name, value) {
    const packet = setSetting(name, value);
    this.logs.push({ time: new Date().toISOString(), direction: 'preview', message: hex(packet) });
    this.state[name] = value;
    await this.update();
    this.emit('log', this.logs);
  }
  async control(name) {
    control(name);
    if (name === 'power') this.state.power = this.state.power === 1 ? 0 : 1;
    if (name === 'playPause') this.state.playing = this.state.playing ? 0 : 1;
    if (name === 'volumeUp') this.state.volume = Math.min(100, this.state.volume + 1);
    if (name === 'volumeDown') this.state.volume = Math.max(0, this.state.volume - 1);
    await this.update();
  }
  refresh() {
    return this.update();
  }
  disconnect() {
    this.status = 'disconnected';
    this.emit('status', this.status);
  }
  diagnostics() {
    return { app: 'tcl-soundbar-control', preview: true, state: this.state, logs: this.logs };
  }
}
