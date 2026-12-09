import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseFrame, decodeState } from '../public/protocol.js';
const cases = JSON.parse(
  await readFile(new URL('../native/tests/protocol-fixtures.json', import.meta.url), 'utf8'),
);
test('native compatibility fixtures match the established report decoder, including SET echoes and version-2 packets', () => {
  for (const item of cases) {
    const packet = parseFrame(Uint8Array.from(item.packet));
    assert.deepEqual(packet ? decodeState(packet) : {}, item.expectedState, item.name);
  }
});
