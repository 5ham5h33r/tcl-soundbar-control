import { test, expect } from '@playwright/test';

import { mockBluetooth } from './helpers/bluetooth.js';
import { openProfiles, closeProfiles } from './helpers/panels.js';

test('disconnected controls cannot send commands and preview never opens Bluetooth', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'HDMI eARC TV audio' })).toBeDisabled();
  await page.getByRole('button', { name: 'Try demo' }).click();
  await expect(page.locator('#status-text')).toHaveText('Demo mode');
  await page.getByRole('button', { name: 'Bluetooth Wireless audio' }).click();
  await expect(page.locator('#source-summary')).toHaveText('Bluetooth selected');
  await expect(page.locator('#listening-source')).toHaveText('Bluetooth');
  await expect(page.locator('#message')).toContainText('No soundbar commands are sent');
  await page.getByRole('button', { name: 'Exit demo' }).click();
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
  await openProfiles(page);
  await expect(page.getByRole('button', { name: 'Sonic 2 Not configured' })).toBeDisabled();
  await closeProfiles(page);
  await page.getByRole('button', { name: 'Bluetooth Wireless audio' }).click();
  await expect(page.locator('#source-summary')).toHaveText('Bluetooth selected');
  await expect(page.locator('#listening-source')).toHaveText('Bluetooth');
  await expect(page.locator('#message')).toBeEmpty();
  await expect(page.locator('#control-feedback')).toBeEmpty();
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
  await openProfiles(page);
  await page.getByRole('button', { name: 'Sonic 1 Saved profile' }).click();
  await expect(page.getByRole('button', { name: 'Sonic 1 Saved profile' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await closeProfiles(page);
  await page.getByRole('button', { name: 'Mute', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Unmute', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Toggle soundbar power' }).click();
  await expect(page.locator('.display-muted-state')).toBeVisible();
  await expect(page.locator('#power-text')).toHaveText('Standby');
  await expect(page.locator('#message')).toBeEmpty();
  await expect(page.locator('#remote-feedback')).toBeEmpty();
  await page.evaluate(() => window.disconnectTestDevice());
  await expect(page.locator('#status-text')).toHaveText('Not connected');
  await expect(page.locator('#bass')).toBeDisabled();
  await expect(page.locator('#listening-source')).toHaveText('Not connected');
  await expect(page.locator('.display-muted-state')).toBeHidden();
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
  await expect(page.locator('#message')).toBeEmpty();
  await expect(page.getByRole('button', { name: 'Optical Digital audio' })).toHaveAttribute(
    'aria-busy',
    'true',
  );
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
  await page.goto('/');
  await page.getByRole('button', { name: 'Try demo' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Device & connection details', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export connection log' }).click();
  expect((await download).suggestedFilename()).toMatch(/^soundbar-connection-.*\.json$/);
});

test('everyday controls fit laptop viewports without page scrolling', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try demo' }).click();
  for (const size of [
    { width: 1280, height: 720 },
    { width: 1024, height: 640 },
  ]) {
    await page.setViewportSize(size);
    expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(true);
    await expect(page.getByRole('button', { name: /^AI Sonic profiles/ })).toBeInViewport();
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
  await expect(page.locator('#remote-view .profile-summary')).toHaveText('Sonic 1');
  await handset.getByRole('button', { name: 'Next saved AI Sonic profile' }).click();
  await expect(page.locator('#remote-view .profile-summary')).toHaveText('Sonic 3');
  await handset.getByRole('button', { name: 'Select Bluetooth input' }).click();
  await expect(page.locator('#remote-source-value')).toHaveText('Bluetooth');
  await expect(handset.getByRole('button', { name: 'Play', exact: true })).toBeEnabled();
  await expect(handset.getByRole('button', { name: 'LED brightness unavailable' })).toBeDisabled();
  await page.getByRole('button', { name: 'Controls', exact: true }).click();
  await expect(page.getByRole('switch', { name: 'Night mode' })).toBeChecked();
  await expect(page.locator('#bass-value')).toHaveText('+1');
  await expect(page.locator('#treble-value')).toHaveText('-1');
  await expect(page.locator('#source-summary')).toHaveText('Bluetooth selected');
  await expect(page.locator('#listening-source')).toHaveText('Bluetooth');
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
