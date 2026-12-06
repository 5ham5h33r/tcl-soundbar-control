import { test, expect } from '@playwright/test';

async function mockBluetooth(page, { failure = false, noReports = false } = {}) {
  await page.addInitScript(
    ({ failure, noReports }) => {
      window.testWrites = [];
      window.testPickerCount = 0;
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
        if (noReports) return;
        const raw = packet();
        notify.value = new DataView(raw.buffer);
        notify.dispatchEvent(new Event('characteristicvaluechanged'));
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
          if (failure) throw new Error('GATT write failed');
          const cmd = bytes[9];
          if (bytes[3] === 5) {
            setTimeout(report, 20);
            return;
          }
          if (commands[cmd]) state[commands[cmd]] = bytes[11] > 127 ? bytes[11] - 256 : bytes[11];
          else if (cmd === 6) state.power = state.power ? 0 : 1;
          else if (cmd === 11) state.volume++;
          else if (cmd === 12) state.volume--;
          else if (cmd === 13) state.playing = state.playing ? 0 : 1;
        },
      };
      const device = new EventTarget();
      device.name = 'tcl_B14S55H0_TEST';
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
        async getPrimaryService() {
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
          async requestDevice(options) {
            window.testPickerCount++;
            window.testPickerOptions = options;
            return device;
          },
        },
      });
    },
    { failure, noReports },
  );
}
test('disconnected controls cannot send commands and preview never opens Bluetooth', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'HDMI eARC TV audio' })).toBeDisabled();
  await page.getByRole('button', { name: 'Preview controls' }).click();
  await expect(page.locator('#status-text')).toHaveText('Preview mode');
  await page.getByRole('button', { name: 'Bluetooth Wireless audio' }).click();
  await expect(page.locator('#source-summary')).toHaveText('Bluetooth selected');
  await expect(page.locator('#message')).toContainText('simulated');
  await page.getByRole('button', { name: 'Exit preview' }).click();
  await expect(page.locator('#status-text')).toHaveText('Not connected');
  await expect(page.locator('#volume-value')).toHaveText('--');
});
test('sends exact source packet, reads reports, and exposes tone, EQ, effects, profiles, and playback', async ({
  page,
}) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await mockBluetooth(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect soundbar' }).click();
  await expect(page.locator('#status-text')).toHaveText('Connected');
  await expect(page.locator('#volume-value')).toHaveText('24');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Sonic 2 Not configured' })).toBeDisabled();
  await page.getByRole('button', { name: 'Bluetooth Wireless audio' }).click();
  await expect(page.locator('#source-summary')).toHaveText('Bluetooth selected');
  expect(
    await page.evaluate(() =>
      window.testWrites.some((x) => x.join(',') === '82,67,1,1,0,26,0,6,0,15,0,5,0,0'),
    ),
  ).toBe(true);
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Movie', exact: true }).click();
  await expect(page.locator('#eq-value')).toHaveText('Movie');
  await page.getByRole('switch', { name: 'Night mode' }).click();
  await expect(page.getByRole('switch', { name: 'Night mode' })).toBeChecked();
  await page.locator('#bass').fill('-6');
  await page.locator('#bass').dispatchEvent('change');
  await expect(page.locator('#bass-value')).toHaveText('-6');
  await page.getByRole('button', { name: 'Sonic 1 Saved profile' }).click();
  await expect(page.getByRole('button', { name: 'Sonic 1 Saved profile' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Mute', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Unmute', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Toggle soundbar power' }).click();
  await expect(page.locator('#power-text')).toHaveText('Standby');
  await expect(page.locator('#message')).toContainText('confirmed by the soundbar');
  await page.evaluate(() => window.disconnectTestDevice());
  await expect(page.locator('#status-text')).toHaveText('Not connected');
  await expect(page.locator('#bass')).toBeDisabled();
  expect(errors).toEqual([]);
});
test('never shows unreported values as confirmed, and surfaces failed writes', async ({ page }) => {
  await mockBluetooth(page, { noReports: true });
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect soundbar' }).click();
  await expect(page.locator('#status-text')).toHaveText('Connected');
  await expect(page.locator('#volume-value')).toHaveText('--');
  await page.getByRole('button', { name: 'Optical Digital audio' }).click();
  await expect(page.getByRole('button', { name: 'Optical Digital audio' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await expect(page.locator('#message')).toContainText('Waiting for');
  await page.evaluate(() => window.disconnectTestDevice());
  await expect(page.locator('#status-text')).toHaveText('Not connected');
});
test('initial GATT failure cleans up the connection', async ({ page }) => {
  await mockBluetooth(page, { failure: true });
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect soundbar' }).click();
  await expect(page.locator('#message')).toContainText('GATT write failed');
  await expect(page.locator('#status-text')).toHaveText('Not connected');
});
test('works at phone size with no overflow and exports useful diagnostics', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Preview controls' }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Device & connection details', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export connection log' }).click();
  expect((await download).suggestedFilename()).toMatch(/^soundbar-connection-.*\.json$/);
});

test('everyday controls fit laptop viewports without page scrolling', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Preview controls' }).click();
  for (const size of [
    { width: 1280, height: 720 },
    { width: 1024, height: 640 },
  ]) {
    await page.setViewportSize(size);
    expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(true);
    await expect(page.locator('#profiles')).toBeInViewport();
    await expect(page.locator('#play-pause')).toBeInViewport();
    await page.getByRole('button', { name: 'Remote', exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(true);
    await expect(page.locator('.handset-brand')).toBeInViewport();
    await page.getByRole('button', { name: 'Controls', exact: true }).click();
  }
});

test('handset and compact view share one connection and reported settings', async ({ page }) => {
  await mockBluetooth(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect soundbar' }).click();
  await expect(page.locator('#volume-value')).toHaveText('24');
  await page.getByRole('button', { name: 'Remote', exact: true }).click();
  const handset = page.locator('.handset');
  await handset.getByRole('button', { name: 'Next input source' }).click();
  await expect(page.locator('#remote-source-value')).toHaveText('Optical');
  await expect(handset.getByRole('button', { name: 'Play', exact: true })).toBeDisabled();
  await handset.getByRole('button', { name: 'Night', exact: true }).click();
  await expect(handset.getByRole('button', { name: 'Night', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await handset.getByRole('button', { name: 'Bass', exact: true }).click();
  await handset.getByRole('button', { name: 'Increase bass' }).click();
  await expect(page.locator('#adjustment-value')).toHaveText('Bass +1');
  await expect(page.locator('#remote-volume-value')).toHaveText('24 / 100');
  expect(
    await page.evaluate(() =>
      window.testWrites.some((x) => x.join(',') === '82,67,1,1,0,11,0,6,0,4,0,1,0,0'),
    ),
  ).toBe(true);
  await handset.getByRole('button', { name: 'Treble', exact: true }).click();
  await handset.getByRole('button', { name: 'Decrease treble' }).click();
  await expect(page.locator('#adjustment-value')).toHaveText('Treble -1');
  await handset.getByRole('button', { name: 'Next sound mode' }).click();
  await expect(page.locator('#remote-mode-value')).toHaveText('Movie');
  await handset.getByRole('button', { name: 'Next saved AI Sonic profile' }).click();
  await expect(page.locator('#remote-view [data-profile="1"]')).toHaveAttribute('aria-pressed', 'true');
  await handset.getByRole('button', { name: 'Next saved AI Sonic profile' }).click();
  await expect(page.locator('#remote-view [data-profile="3"]')).toHaveAttribute('aria-pressed', 'true');
  await handset.getByRole('button', { name: 'Select Bluetooth input' }).click();
  await expect(page.locator('#remote-source-value')).toHaveText('Bluetooth');
  await expect(handset.getByRole('button', { name: 'Play', exact: true })).toBeEnabled();
  await expect(handset.getByRole('button', { name: 'LED brightness unavailable' })).toBeDisabled();
  await page.getByRole('button', { name: 'Controls', exact: true }).click();
  await expect(page.getByRole('switch', { name: 'Night mode' })).toBeChecked();
  await expect(page.locator('#bass-value')).toHaveText('+1');
  await expect(page.locator('#treble-value')).toHaveText('-1');
  await expect(page.locator('#source-summary')).toHaveText('Bluetooth selected');
  expect(await page.evaluate(() => window.testPickerCount)).toBe(1);
  await page.getByRole('button', { name: 'Remote', exact: true }).click();
  await page.evaluate(() => window.disconnectTestDevice());
  await expect(handset.getByRole('button', { name: 'Next input source' })).toBeDisabled();
  await expect(handset.getByRole('button', { name: 'Increase treble' })).toBeDisabled();
  await expect(page.locator('#remote-volume-value')).toHaveText('--');
});

test('remembers view preference and keeps help out of the control layout', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Remote', exact: true }).click();
  await page.reload();
  await expect(page.locator('#remote-view')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remote', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Connection help', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Connection help' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Connection help' })).not.toBeVisible();
  await expect(page.locator('#remote-view')).toBeVisible();
});
