import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mockBluetooth } from './helpers/bluetooth.js';

async function connected(page) {
  await mockBluetooth(page, { remembered: true, autoReconnect: true });
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#volume-value')).toHaveText('24');
}

test('remembers the explicit choice and restores after reload without opening a picker', async ({ page }) => {
  await connected(page);
  expect(await page.evaluate(() => window.testPickerCount)).toBe(1);
  await page.reload();
  await expect(page.locator('#volume-value')).toHaveText('24');
  expect(await page.evaluate(() => window.testPickerCount)).toBe(0);
  await expect(page.locator('#source-summary')).toHaveText('HDMI eARC selected');
});

test('a failed first connection retries the permitted device instead of asking again', async ({ page }) => {
  await mockBluetooth(page, { remembered: true, autoReconnect: true });
  await page.goto('/');
  await page.evaluate(() => {
    window.testConnectionFailure = true;
  });
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#status-text')).toHaveText('Reconnecting...');
  await expect(page.locator('#volume-value')).toHaveText('--');
  await page.evaluate(() => {
    window.testConnectionFailure = false;
  });
  await expect(page.locator('#volume-value')).toHaveText('24', { timeout: 10000 });
  expect(await page.evaluate(() => window.testPickerCount)).toBe(1);
});

test('lost connection clears values and reconnects using only read requests', async ({ page }) => {
  await connected(page);
  await page.evaluate(() => {
    window.testWrites = [];
    window.disconnectTestDevice();
  });
  await expect(page.locator('#status-text')).toHaveText('Reconnecting...');
  await expect(page.locator('#volume-value')).toHaveText('--');
  await expect(page.locator('#volume')).toBeDisabled();
  await expect(page.locator('#volume-value')).toHaveText('24', { timeout: 10000 });
  expect(await page.evaluate(() => window.testWrites.every((packet) => [1, 24].includes(packet[9])))).toBe(
    true,
  );
  expect(await page.evaluate(() => window.testPickerCount)).toBe(1);
});

test('manual disconnect and reconnect preferences are respected across reload', async ({ page }) => {
  await connected(page);
  await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await expect(page.locator('#status-text')).toHaveText('Not connected');
  await page.getByRole('button', { name: 'Device & connection details', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Reconnect automatically' }).uncheck();
  await page.reload();
  await expect(page.locator('#status-text')).toHaveText('Not connected');
  await expect(page.locator('#volume-value')).toHaveText('--');
  expect(await page.evaluate(() => window.testPickerCount)).toBe(0);
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#volume-value')).toHaveText('24');
  expect(await page.evaluate(() => window.testPickerCount)).toBe(0);
});

test('revoked permissions have an explicit recovery without an automatic popup', async ({ page }) => {
  await connected(page);
  await page.evaluate(() => localStorage.removeItem('test-permission'));
  await page.reload();
  await expect(page.locator('#message')).toContainText('permission was removed');
  await expect(page.locator('#status-text')).toHaveText('Not connected');
  expect(await page.evaluate(() => window.testPickerCount)).toBe(0);
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#volume-value')).toHaveText('24');
  expect(await page.evaluate(() => window.testPickerCount)).toBe(1);
});

test('Forget cancels an advertisement wait, removes permission, and stops retries', async ({ page }) => {
  await connected(page);
  await page.evaluate(() => {
    window.testWrites = [];
    window.testAdvertisingOff = true;
    window.disconnectTestDevice();
  });
  await expect(page.locator('#status-text')).toHaveText('Reconnecting...');
  // Wait for the automatic attempt to enter its advertisement wait.
  await expect(page.locator('#log')).toContainText('Looking for a fresh advertisement', { timeout: 10000 });
  await page.getByRole('button', { name: 'Device & connection details', exact: true }).click();
  await page.getByRole('button', { name: 'Forget soundbar', exact: true }).click();
  await expect(page.locator('#remembered-device')).toHaveText('No soundbar saved yet');
  await page.reload();
  await expect(page.locator('#status-text')).toHaveText('Not connected');
  expect(await page.evaluate(() => localStorage.getItem('test-permission'))).toBeNull();
  expect(await page.evaluate(() => window.testPickerCount)).toBe(0);
});

test('device preferences are accessible and runtime requests stay on this laptop', async ({ page }) => {
  const external = [];
  page.on('request', (request) => {
    if (!['localhost', '127.0.0.1'].includes(new URL(request.url()).hostname)) external.push(request.url());
  });
  await connected(page);
  await page.getByRole('button', { name: 'Device & connection details', exact: true }).focus();
  await page.keyboard.press('Enter');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Device & connection details', exact: true })).toBeFocused();
  expect(external).toEqual([]);
});

test('stopping the Windows launcher clears controls and explains how to reopen', async ({ page }) => {
  await mockBluetooth(page, { remembered: true, autoReconnect: true });
  let requests = 0;
  await page.route('**/app-info.json', (route) => {
    requests++;
    return requests === 1 ? route.fulfill({ json: { browserApp: true } }) : route.abort();
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#volume-value')).toHaveText('24');
  await expect(page.locator('#message')).toContainText('Windows app has stopped', { timeout: 15000 });
  await expect(page.locator('#volume-value')).toHaveText('--');
  await expect(page.locator('#volume')).toBeDisabled();
  await expect(page.locator('#connect')).toBeDisabled();
});

test('turning off automatic reconnect cancels its active scan but keeps the saved choice', async ({
  page,
}) => {
  await connected(page);
  await page.evaluate(() => {
    window.testAdvertisingOff = true;
    window.disconnectTestDevice();
  });
  await expect(page.locator('#log')).toContainText('Looking for a fresh advertisement', { timeout: 10000 });
  await page.getByRole('button', { name: 'Device & connection details', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Reconnect automatically' }).uncheck();
  await expect(page.locator('#status-text')).toHaveText('Not connected');
  await expect(page.locator('#remembered-device')).toHaveText('tcl_B14S55H0_TEST');
  await page.getByRole('button', { name: 'Close device details', exact: true }).click();
  await page.evaluate(() => {
    window.testAdvertisingOff = false;
  });
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#volume-value')).toHaveText('24');
  expect(await page.evaluate(() => window.testPickerCount)).toBe(1);
});

test('manual connection is the default and reuses the saved permission without automatic reconnect', async ({
  page,
}) => {
  await mockBluetooth(page, { remembered: true });
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.setItem(
      'soundbar-device',
      JSON.stringify({ id: 's55h-test-device', name: 'tcl_B14S55H0_TEST' }),
    );
    localStorage.setItem('test-permission', 'granted');
    localStorage.setItem('soundbar-reconnect', 'true');
    localStorage.removeItem('soundbar-reconnect-opt-in');
  });
  await page.reload();
  await expect(page.locator('#status-text')).toHaveText('Not connected');
  await expect(page.getByRole('button', { name: 'Connect soundbar', exact: true })).toBeEnabled();
  expect(await page.evaluate(() => window.testPickerCount)).toBe(0);
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#volume-value')).toHaveText('24');
  expect(await page.evaluate(() => window.testPickerCount)).toBe(0);
});

test('Choose soundbar interrupts a background advertisement wait and opens the normal picker', async ({
  page,
}) => {
  await connected(page);
  await page.evaluate(() => {
    window.testAdvertisingOff = true;
    window.disconnectTestDevice();
  });
  await expect(page.locator('#log')).toContainText('Looking for a fresh advertisement', { timeout: 10000 });
  await page.getByRole('button', { name: 'Choose soundbar', exact: true }).click();
  await expect(page.locator('#volume-value')).toHaveText('24');
  await expect(page.locator('#status-text')).toHaveText('Connected');
  expect(await page.evaluate(() => window.testPickerCount)).toBe(2);
});

test('a cancelled connection cannot disconnect or overwrite a newer manual selection', async ({ page }) => {
  await mockBluetooth(page, { remembered: true });
  await page.goto('/');
  await page.evaluate(() => {
    window.testPendingConnection = new Promise((resolve) => {
      window.releaseOldConnection = resolve;
    });
  });
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#status-text')).toHaveText('Connecting...');
  await page.evaluate(() => {
    window.testPendingConnection = null;
  });
  await page.getByRole('button', { name: 'Choose soundbar', exact: true }).click();
  await expect(page.locator('#volume-value')).toHaveText('24');
  await page.evaluate(() => window.releaseOldConnection());
  await expect(page.locator('#status-text')).toHaveText('Connected');
  await expect(page.locator('#message')).toBeEmpty();
  expect(await page.evaluate(() => window.testPickerCount)).toBe(2);
});

test('manual Connect reuses its saved grant after disconnect and reload while Choose still opens the picker', async ({
  page,
}) => {
  await mockBluetooth(page, { remembered: true, autoReconnect: false });
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Disconnect', exact: true })).toBeEnabled();
  expect(await page.evaluate(() => window.testPickerCount)).toBe(1);
  await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Disconnect', exact: true })).toBeEnabled();
  expect(await page.evaluate(() => window.testPickerCount)).toBe(1);
  await page.reload();
  await expect(page.locator('#status-text')).toHaveText('Not connected');
  expect(await page.evaluate(() => window.testPickerCount)).toBe(0);
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Disconnect', exact: true })).toBeEnabled();
  expect(await page.evaluate(() => window.testPickerCount)).toBe(0);
  await page.getByRole('button', { name: 'Choose soundbar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Disconnect', exact: true })).toBeEnabled();
  expect(await page.evaluate(() => window.testPickerCount)).toBe(1);
  expect(await page.evaluate(() => localStorage.getItem('soundbar-reconnect-opt-in'))).toBe('false');
});

test('manual Connect tries the saved GATT device even without advertisements', async ({ page }) => {
  await mockBluetooth(page, { remembered: true, autoReconnect: false });
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#volume-value')).toHaveText('24');
  await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await page.evaluate(() => {
    window.testAdvertisingOff = true;
  });
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#volume-value')).toHaveText('24');
  await expect(page.locator('#log')).not.toContainText('Looking for a fresh advertisement');
  expect(await page.evaluate(() => window.testPickerCount)).toBe(1);
});

test('a failed manual saved-device connection stays recoverable through Choose soundbar', async ({
  page,
}) => {
  await mockBluetooth(page, { remembered: true, autoReconnect: false });
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#volume-value')).toHaveText('24');
  await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await page.evaluate(() => {
    window.testAdvertisingOff = true;
    window.testConnectionFailure = true;
  });
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#status-text')).toHaveText('Not connected');
  await expect(page.locator('#message')).toContainText('Connection attempt failed');
  expect(await page.evaluate(() => window.testPickerCount)).toBe(1);
  await page.evaluate(() => {
    window.testConnectionFailure = false;
  });
  await page.getByRole('button', { name: 'Choose soundbar', exact: true }).click();
  await expect(page.locator('#volume-value')).toHaveText('24');
  expect(await page.evaluate(() => window.testPickerCount)).toBe(2);
});

test('a missing Chromium device cache refreshes discovery once without another picker or setting writes', async ({
  page,
}) => {
  await mockBluetooth(page, { remembered: true });
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#volume-value')).toHaveText('24');
  await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await page.evaluate(() => {
    window.testMissingCacheFailures = 1;
    window.testWrites = [];
  });
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#volume-value')).toHaveText('24');
  await expect(page.locator('#message')).toBeEmpty();
  await expect(page.locator('#log')).toContainText('Refreshing discovery');
  expect(await page.evaluate(() => window.testConnectCount)).toBe(3);
  expect(await page.evaluate(() => window.testPickerCount)).toBe(1);
  expect(await page.evaluate(() => window.testWrites.every((packet) => [1, 24].includes(packet[9])))).toBe(
    true,
  );
});

test('an undiscoverable control device explains audio can still work and stops after its bounded refresh', async ({
  page,
}) => {
  await mockBluetooth(page, { remembered: true });
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#volume-value')).toHaveText('24');
  await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await page.evaluate(() => {
    window.testMissingCacheFailures = 1;
    window.testAdvertisingOff = true;
  });
  await page.clock.install();
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#log')).toContainText('Refreshing discovery');
  await page.clock.fastForward(18001);
  await expect(page.locator('#status-text')).toHaveText('Not connected');
  await expect(page.locator('#message')).toContainText('control connection');
  await expect(page.locator('#message')).toContainText('Bluetooth audio can still work');
  await expect(page.locator('#message')).not.toContainText('no longer in range');
  const connects = await page.evaluate(() => window.testConnectCount);
  await page.clock.fastForward(60000);
  expect(await page.evaluate(() => window.testConnectCount)).toBe(connects);
  expect(await page.evaluate(() => window.testPickerCount)).toBe(1);
  await expect(page.getByRole('button', { name: 'Choose soundbar', exact: true })).toBeEnabled();
});

test('Choose soundbar cancels the manual cache refresh without a late retry', async ({ page }) => {
  await mockBluetooth(page, { remembered: true });
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#volume-value')).toHaveText('24');
  await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await page.evaluate(() => {
    window.testMissingCacheFailures = 1;
    window.testAdvertisingOff = true;
  });
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#log')).toContainText('Refreshing discovery');
  await page.getByRole('button', { name: 'Choose soundbar', exact: true }).click();
  await expect(page.locator('#volume-value')).toHaveText('24');
  await expect(page.locator('#message')).toBeEmpty();
  expect(await page.evaluate(() => window.testConnectCount)).toBe(3);
  expect(await page.evaluate(() => window.testPickerCount)).toBe(2);
});

test('a cache refresh retries only once and keeps the raw error in diagnostics', async ({ page }) => {
  await mockBluetooth(page, { remembered: true });
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#volume-value')).toHaveText('24');
  await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await page.evaluate(() => {
    window.testMissingCacheFailures = 2;
  });
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#status-text')).toHaveText('Not connected');
  await expect(page.locator('#message')).toContainText('control connection');
  await expect(page.locator('#message')).not.toContainText('no longer in range');
  await expect(page.locator('#log')).toContainText('Bluetooth Device is no longer in range.');
  expect(await page.evaluate(() => window.testConnectCount)).toBe(3);
  expect(await page.evaluate(() => window.testPickerCount)).toBe(1);
});

test('manual Connect retries transient Windows failures without reopening the picker or writing settings', async ({
  page,
}) => {
  await mockBluetooth(page, { remembered: true });
  await page.goto('/');
  await page.evaluate(() => {
    window.testTransientConnectFailures = 2;
  });
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#volume-value')).toHaveText('24', { timeout: 10000 });
  await expect(page.locator('#message')).toBeEmpty();
  expect(await page.evaluate(() => window.testConnectCount)).toBe(3);
  expect(await page.evaluate(() => window.testPickerCount)).toBe(1);
  expect(await page.evaluate(() => localStorage.getItem('soundbar-reconnect-opt-in'))).toBe('false');
  expect(await page.evaluate(() => window.testWrites.every((packet) => [1, 24].includes(packet[9])))).toBe(
    true,
  );
});

test('a disconnect during service retrieval is recovered before enabling controls', async ({ page }) => {
  await mockBluetooth(page, { remembered: true });
  await page.goto('/');
  await page.evaluate(() => {
    window.testSetupDisconnectFailures = 1;
  });
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#log')).toContainText('Retrying Windows control setup (2/3)');
  await expect(page.locator('#volume-value')).toHaveText('--');
  await expect(page.locator('#volume')).toBeDisabled();
  await expect(page.locator('#volume-value')).toHaveText('24', { timeout: 10000 });
  expect(await page.evaluate(() => window.testConnectCount)).toBe(2);
  expect(await page.evaluate(() => window.testPickerCount)).toBe(1);
});

test('manual connection retries stop at three attempts and remain stopped with auto reconnect off', async ({
  page,
}) => {
  await mockBluetooth(page, { remembered: true });
  await page.goto('/');
  await page.clock.install();
  await page.evaluate(() => {
    window.testTransientConnectFailures = 20;
  });
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#log')).toContainText('Retrying Windows control setup (2/3)');
  await page.clock.fastForward(1501);
  await expect(page.locator('#log')).toContainText('Retrying Windows control setup (3/3)');
  await page.clock.fastForward(3001);
  await expect(page.locator('#status-text')).toHaveText('Not connected');
  await expect(page.locator('#message')).toContainText("Couldn't open the soundbar's control connection");
  expect(await page.evaluate(() => window.testConnectCount)).toBe(3);
  await page.clock.fastForward(60000);
  expect(await page.evaluate(() => window.testConnectCount)).toBe(3);
  expect(await page.evaluate(() => window.testPickerCount)).toBe(1);
});

test('Select soundbar cancels a retry delay and the old timer cannot disturb its new connection', async ({
  page,
}) => {
  await mockBluetooth(page, { remembered: true });
  await page.goto('/');
  await page.clock.install();
  await page.evaluate(() => {
    window.testTransientConnectFailures = 1;
  });
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#log')).toContainText('Retrying Windows control setup (2/3)');
  await expect(page.locator('#connect')).toBeDisabled();
  await page.locator('#connection-options').click();
  await page.getByRole('button', { name: 'Select soundbar', exact: true }).click();
  await expect(page.locator('#volume-value')).toHaveText('24');
  await page.clock.fastForward(60000);
  await expect(page.locator('#status-text')).toHaveText('Connected');
  expect(await page.evaluate(() => window.testConnectCount)).toBe(2);
  expect(await page.evaluate(() => window.testPickerCount)).toBe(2);
});

test('automatic reconnect cannot compete with the bounded manual retry in progress', async ({ page }) => {
  await mockBluetooth(page, { remembered: true, autoReconnect: true });
  await page.goto('/');
  await page.clock.install();
  await page.evaluate(() => {
    window.testTransientConnectFailures = 2;
  });
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#log')).toContainText('Retrying Windows control setup (2/3)');
  await page.clock.fastForward(1501);
  await expect(page.locator('#log')).toContainText('Retrying Windows control setup (3/3)');
  await page.clock.fastForward(2500);
  expect(await page.evaluate(() => window.testConnectCount)).toBe(2);
  await page.clock.fastForward(501);
  await expect(page.locator('#volume-value')).toHaveText('24');
  await page.clock.fastForward(30000);
  expect(await page.evaluate(() => window.testConnectCount)).toBe(3);
  expect(await page.evaluate(() => window.testPickerCount)).toBe(1);
});
