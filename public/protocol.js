// Original implementation from static analysis of TCL Home 7.1.4.
// See docs/PROTOCOL.md for evidence, APK hashes, and model scope.
export const UUID = Object.freeze({
  advertised: '0000fff6-0000-1000-8000-00805f9b34fb',
  services: ['0000f500-0000-1000-8000-00805f9b34fb', 'e49a25f8-f69a-11e8-8eb2-f2801f1b9fd1'],
  write: 'e49a25e0-f69a-11e8-8eb2-f2801f1b9fd1',
  notify: 'e49a28e1-f69a-11e8-8eb2-f2801f1b9fd1',
});
export const S55H_PRODUCT_KEYS = Object.freeze(['AqtoOTu397QsVTgT', 'eKRy22aqcQ2zTqbf', 'Xj5LOnygs4dj7Veq']);
export const requestIdentity = () => frame(10);
export function decodeIdentity(packet) {
  if (packet.type !== 1 || packet.command !== 10) return null;
  return new TextDecoder().decode(packet.data).replace(/\0/g, '').trim();
}
export const SOURCES = Object.freeze([
  { id: 1, name: 'HDMI eARC', detail: 'TV audio', icon: 'tv' },
  { id: 2, name: 'Optical', detail: 'Digital audio', icon: 'optical' },
  { id: 3, name: 'AUX', detail: '3.5 mm input', icon: 'cable' },
  { id: 4, name: 'USB', detail: 'Local playback', icon: 'usb' },
  { id: 5, name: 'Bluetooth', detail: 'Wireless audio', icon: 'bluetooth' },
]);
export const MODES = Object.freeze([
  { id: 6, name: 'Standard' },
  { id: 3, name: 'Movie' },
  { id: 1, name: 'Music' },
  { id: 2, name: 'Voice' },
  { id: 4, name: 'Game' },
  { id: 5, name: 'Sports' },
]);
export const SETTINGS = Object.freeze({
  volume: { command: 2, min: 0, max: 100 },
  profile: { command: 3, min: 0, max: 3 },
  bass: { command: 4, min: -6, max: 6 },
  treble: { command: 5, min: -6, max: 6 },
  mute: { command: 14, min: 0, max: 1 },
  source: { command: 15, values: SOURCES.map((x) => x.id) },
  eq: { command: 17, values: MODES.map((x) => x.id) },
  dts: { command: 18, min: 0, max: 1 },
  night: { command: 19, min: 0, max: 1 },
  surround: { command: 20, min: 0, max: 1 },
  dialogue: { command: 22, min: 0, max: 1 },
});
export function bytesOf(value) {
  if (value instanceof DataView) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  if (value instanceof Uint8Array) return value;
  return Uint8Array.from(value);
}

// Bytes 6..end are summed modulo 256. Length is the payload after the 8-byte header.
export function frame(command, data = [0, 0, 0, 0], type = 1) {
  if (!Number.isInteger(command) || command < 0 || command > 255 || data.length > 1014)
    throw new RangeError('Invalid command or payload');
  if (!Number.isInteger(type) || type < 1 || type > 7) throw new RangeError('Invalid packet type');
  if (Array.from(data).some((value) => !Number.isInteger(value) || value < 0 || value > 255))
    throw new RangeError('Payload must contain bytes');
  const length = data.length + 2;
  const packet = new Uint8Array(length + 8);
  packet.set([0x52, 0x43, 1, type, 0, 0, length >> 8, length & 255, 0, command, ...data]);
  packet[5] = packet.slice(6).reduce((sum, value) => (sum + value) & 255, 0);
  return packet;
}
export function setSetting(name, value) {
  const setting = SETTINGS[name];
  if (
    !setting ||
    !Number.isInteger(value) ||
    (setting.values ? !setting.values.includes(value) : value < setting.min || value > setting.max)
  )
    throw new RangeError('Invalid ' + name + ' value');
  return frame(setting.command, [0, value & 255, 0, 0]);
}
export const requestState = () => frame(1, [0, 0, 0, 0], 5);
export const requestVersion = () => frame(24);
export const CONTROL = Object.freeze({
  power: 6,
  previous: 7,
  next: 8,
  volumeUp: 11,
  volumeDown: 12,
  playPause: 13,
  pairing: 16,
});
export function control(name) {
  if (!Object.hasOwn(CONTROL, name)) throw new RangeError('Unknown control');
  return frame(CONTROL[name]);
}
export function parseFrame(value) {
  const bytes = bytesOf(value);
  if (
    bytes.length < 9 ||
    bytes[0] !== 0x52 ||
    bytes[1] !== 0x43 ||
    ![1, 2].includes(bytes[2]) ||
    ((bytes[6] << 8) | bytes[7]) + 8 !== bytes.length
  )
    return null;
  if (bytes.slice(6).reduce((sum, byte) => (sum + byte) & 255, 0) !== bytes[5]) return null;
  return {
    type: bytes[3],
    command: bytes.length >= 10 ? bytes[9] : null,
    data: bytes.slice(10),
    raw: bytes.slice(),
  };
}
export class FrameStream {
  buffer = new Uint8Array();
  reset() {
    this.buffer = new Uint8Array();
  }
  push(value) {
    this.buffer = Uint8Array.from([...this.buffer, ...bytesOf(value)]);
    const frames = [];
    while (this.buffer.length) {
      let start = -1;
      for (let i = 0; i < this.buffer.length - 1; i++) {
        if (this.buffer[i] === 0x52 && this.buffer[i + 1] === 0x43) {
          start = i;
          break;
        }
      }
      if (start < 0) {
        this.buffer = this.buffer.at(-1) === 0x52 ? Uint8Array.of(0x52) : new Uint8Array();
        break;
      }
      this.buffer = this.buffer.slice(start);
      if (this.buffer.length < 8) break;
      const length = ((this.buffer[6] << 8) | this.buffer[7]) + 8;
      if (![1, 2].includes(this.buffer[2]) || length < 9 || length > 1024) {
        this.buffer = this.buffer.slice(1);
        continue;
      }
      if (this.buffer.length < length) break;
      const parsed = parseFrame(this.buffer.slice(0, length));
      if (parsed) {
        frames.push(parsed);
        this.buffer = this.buffer.slice(length);
      } else this.buffer = this.buffer.slice(1);
    }
    return frames;
  }
}
const signed = (value) => (value > 127 ? value - 256 : value);
const reportFields = {
  0x84: 'volume',
  0x85: 'profile',
  0x86: 'bass',
  0x87: 'treble',
  0x88: 'power',
  0x8f: 'playing',
  0x90: 'mute',
  0x91: 'source',
  0x93: 'eq',
  0x94: 'dts',
  0x95: 'night',
  0x96: 'surround',
  0x98: 'dialogue',
};
function validField(name, value) {
  const bounds = { ...SETTINGS, power: { min: 0, max: 3 }, playing: { min: 0, max: 1 } };
  const spec = bounds[name];
  return spec && (spec.values ? spec.values.includes(value) : value >= spec.min && value <= spec.max);
}
export function decodeState(packet) {
  const state = {};
  const assign = (name, value) => {
    if (name === 'bass' || name === 'treble') value = signed(value);
    if (validField(name, value)) state[name] = value;
  };
  if (packet.type === 5 && packet.raw.length >= 15) {
    const raw = packet.raw;
    for (const [name, offset] of Object.entries({ volume: 10, profile: 11, bass: 12, treble: 13, power: 14 }))
      assign(name, raw[offset]);
    if (raw.length >= 38) {
      for (const [name, offset] of Object.entries({
        playing: 21,
        mute: 22,
        source: 23,
        eq: 25,
        dts: 26,
        night: 27,
        surround: 28,
        dialogue: 30,
      }))
        assign(name, raw[offset]);
      state.profiles = [raw[33], raw[34], raw[35]].map((value) => value === 1);
    }
  } else if (packet.type === 1 && packet.data.length >= 2 && reportFields[packet.command]) {
    assign(reportFields[packet.command], packet.data[1]);
  } else if (packet.type === 1 && packet.command === 24) {
    const version = new TextDecoder()
      .decode(packet.data)
      .replace(/\0/g, '')
      .replace(/[^\x20-\x7e]/g, '')
      .trim();
    if (version) state.version = version.slice(0, 100);
  }
  return state;
}
export const hex = (value) =>
  Array.from(bytesOf(value), (byte) => byte.toString(16).padStart(2, '0')).join(' ');
