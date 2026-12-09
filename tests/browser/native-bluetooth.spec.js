import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function nativeApp(page) {
  let revision = 0,
    status = 'disconnected',
    sessionId = null,
    state = {};
  const commands = [];
  const snapshot = () => ({
    instanceId: 'native-test',
    revision: ++revision,
    status,
    sessionId,
    state,
    logs: [],
    lastReport: status === 'connected' ? new Date().toISOString() : null,
    info: {
      savedId: 'ABCDEF0123456789',
      rememberedName: 'tcl_S55H_TEST',
      autoReconnect: false,
      error: '',
      transport: 'Windows native GATT',
    },
  });
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'bluetooth', {
      configurable: true,
      value: {
        requestDevice() {
          throw Error('Native app must not open the browser Bluetooth picker');
        },
      },
    }),
  );
  await page.route('**/app-info.json', (route) =>
    route.fulfill({
      json: { browserApp: false, bluetoothControls: true, bluetoothToken: 'native-token', version: '1.0.0' },
    }),
  );
  await page.route('**/bluetooth-state', (route) => route.fulfill({ json: snapshot() }));
  await page.route('**/bluetooth-devices', (route) =>
    route.fulfill({ json: [{ id: 'ABCDEF0123456789', name: 'tcl_S55H_TEST', saved: true, nearby: true }] }),
  );
  await page.route('**/bluetooth-command', async (route) => {
    expect(route.request().headers()['x-app-token']).toBe('native-token');
    const body = route.request().postDataJSON();
    commands.push(body);
    if (body.action === 'connect') {
      status = 'connected';
      sessionId = 'a'.repeat(32);
      state = {
        volume: 24,
        source: 3,
        eq: 1,
        bass: 0,
        treble: 0,
        power: 1,
        mute: 0,
        dts: 1,
        surround: 1,
        night: 0,
        dialogue: 0,
      };
    } else if (body.action === 'disconnect') {
      status = 'disconnected';
      sessionId = null;
      state = {};
    } else if (body.action === 'write') {
      expect(body.sessionId).toBe(sessionId);
      const p = body.packet;
      if (p[3] === 1 && p[9] === 2) state = { ...state, volume: p[11] };
    }
    await route.fulfill({ json: snapshot() });
  });
  return { commands, snapshot };
}

test('Windows native Connect uses saved state without a browser picker and survives a page reload', async ({
  page,
}) => {
  const app = await nativeApp(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#volume-value')).toHaveText('24');
  expect(app.commands.filter((x) => x.action === 'connect')).toHaveLength(1);
  await page.reload();
  await expect(page.locator('#volume-value')).toHaveText('24');
  expect(app.commands.filter((x) => x.action === 'disconnect')).toHaveLength(0);
  expect(app.commands.filter((x) => x.action === 'connect')).toHaveLength(1);
  await page.locator('#volume').fill('26');
  await expect(page.locator('#volume-value')).toHaveText('26');
  expect(app.commands.filter((x) => x.action === 'write' && x.packet[9] === 2)).toHaveLength(1);
});

test('Select soundbar uses an accessible native app picker in a compact window', async ({ page }) => {
  const app = await nativeApp(page);
  await page.setViewportSize({ width: 398, height: 629 });
  await page.goto('/');
  await page.locator('#connection-options').click();
  await page.getByRole('button', { name: 'Select soundbar', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Select soundbar', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'tcl_S55H_TEST Nearby control device' })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole('button', { name: 'tcl_S55H_TEST Nearby control device' }).click();
  await expect(page.locator('#volume-value')).toHaveText('24');
  expect(app.commands.filter((x) => x.action === 'connect')[0].deviceId).toBe('ABCDEF0123456789');
});
