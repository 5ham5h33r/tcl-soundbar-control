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
  expect(await page.evaluate(() => window.testPickerCount)).toBe(1);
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
  expect(await page.evaluate(() => window.testPickerCount)).toBe(2);
});

test('manual selection is the default even when the previous version saved auto reconnect', async ({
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
  expect(await page.evaluate(() => window.testPickerCount)).toBe(1);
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
  await expect(page.locator('#message')).toContainText('Connected');
  expect(await page.evaluate(() => window.testPickerCount)).toBe(2);
});
