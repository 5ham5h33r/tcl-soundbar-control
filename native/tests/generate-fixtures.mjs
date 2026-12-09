import { writeFile } from 'node:fs/promises';
import {
  SETTINGS,
  CONTROL,
  frame,
  setSetting,
  control,
  requestState,
  requestVersion,
  parseFrame,
  decodeState,
} from '../../public/protocol.js';
const cases = [];
function add(name, packet, allowedCommand) {
  const parsed = parseFrame(packet);
  cases.push({ name, packet: [...packet], allowedCommand, expectedState: parsed ? decodeState(parsed) : {} });
}
add('state query', requestState(), true);
add('version query', requestVersion(), true);
for (const [key, s] of Object.entries(SETTINGS))
  for (const value of s.values || [s.min, s.max]) add(`${key} ${value}`, setSetting(key, value), true);
for (const key of Object.keys(CONTROL)) add(key, control(key), true);
for (const [cmd, name, value] of [
  [0x84, 'volume', 31],
  [0x86, 'bass', 255],
  [0x87, 'treble', 6],
  [0x88, 'power', 3],
  [0x91, 'source', 5],
  [0x93, 'eq', 1],
  [0x95, 'night', 1],
]) {
  const p = frame(cmd, [0, value]);
  add(`${name} report`, p, false);
  const v2 = p.slice();
  v2[2] = 2;
  add(`${name} version2 report`, v2, false);
}
for (const value of [101, 255]) add('invalid volume ' + value, frame(2, [0, value, 0, 0]), false);
add('invalid source', frame(15, [0, 6, 0, 0]), false);
add('unknown command', frame(200), false);
const raw = new Uint8Array(38);
raw.set([82, 67, 1, 5, 0, 0, 0, 30, 0, 1]);
for (const [at, value] of [
  [10, 24],
  [11, 0],
  [12, 255],
  [13, 2],
  [14, 1],
  [21, 1],
  [22, 0],
  [23, 3],
  [25, 1],
  [26, 1],
  [27, 0],
  [28, 1],
  [30, 0],
  [33, 1],
  [35, 1],
])
  raw[at] = value;
raw[5] = raw.slice(6).reduce((a, b) => (a + b) & 255, 0);
add('complete state', raw, false);
const bad = raw.slice();
bad[5] ^= 1;
add('corrupt checksum', bad, false);
add('version report', frame(24, [...new TextEncoder().encode('1.2.3\0')]), false);
await writeFile(new URL('./protocol-fixtures.json', import.meta.url), JSON.stringify(cases, null, 2) + '\n');
console.log('Wrote ' + cases.length + ' independent JS/C# compatibility fixtures.');
