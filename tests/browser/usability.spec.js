import { showChooser } from './helpers/appearance.js';
import { chooseAppearance } from './helpers/appearance.js';
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { openProfiles, closeProfiles, openSoundSettings } from './helpers/panels.js';
import { mockBluetooth } from './helpers/bluetooth.js';

test('readout icons follow confirmed state and opening panels never writes to Bluetooth', async ({
  page,
}) => {
  await mockBluetooth(page);
  await page.goto('/');
  await expect(page.locator('#listening-source')).toHaveText('Not connected');
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#current-source-icon use')).toHaveAttribute('href', '#i-tv');
  await page.locator('#sources [data-source="5"]').click();
  await expect(page.locator('#listening-source')).toHaveText('Bluetooth');
  await expect(page.locator('#current-source-icon use')).toHaveAttribute('href', '#i-bluetooth');
  await page.getByRole('button', { name: 'Music', exact: true }).click();
  await expect(page.locator('#current-mode-icon use')).toHaveAttribute('href', '#i-mode-music');
  const before = await page.evaluate(() => JSON.stringify(window.testWrites));
  await openProfiles(page);
  await expect(page.getByRole('button', { name: 'Sonic 2 Not configured' })).toBeDisabled();
  await closeProfiles(page);
  await page.locator('#density-toggle').click();
  await expect(page.locator('.app-shell')).toHaveCSS('max-width', '430px');
  await openSoundSettings(page);
  await page.getByRole('button', { name: 'About sound options', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'About sound options', exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'Close sound settings', exact: true }).click();
  expect(await page.evaluate(() => JSON.stringify(window.testWrites))).toBe(before);
  await page.evaluate(() => window.disconnectTestDevice());
  await expect(page.locator('#listening-source')).toHaveText('Not connected');
});

test('primary controls keep visible icons, readable labels and 44px targets in Auto and Compact', async ({
  page,
}) => {
  await page.goto('/');
  await page.locator('#demo').click();
  for (const compact of [false, true]) {
    if (compact) await page.locator('#density-toggle').click();
    for (const selector of [
      '#modes button',
      '#sources button',
      '.volume-actions button',
      '.volume-scale button',
      '.view-tools button',
    ]) {
      const details = await page.locator(selector).evaluateAll((els) =>
        els
          .filter((el) => el.checkVisibility())
          .map((el) => ({
            height: el.getBoundingClientRect().height,
            font: parseFloat(getComputedStyle(el).fontSize),
            width: el.getBoundingClientRect().width,
            icon: [...el.querySelectorAll('svg')].some((s) => s.getBoundingClientRect().width >= 18),
          })),
      );
      for (const detail of details) {
        expect(detail.height).toBeGreaterThanOrEqual(44);
        expect(detail.width).toBeGreaterThanOrEqual(44);
        expect(detail.icon).toBe(true);
      }
    }
    await openSoundSettings(page);
    for (const selector of ['#effects .switch', '#bass', '#treble'])
      for (const size of await page
        .locator(selector)
        .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height)))
        expect(size).toBeGreaterThanOrEqual(44);
    if (await page.locator('#sound-dialog').evaluate((el) => el.open))
      await page.getByRole('button', { name: 'Close sound settings', exact: true }).click();
  }
});

test('sound, profile and input panels pass accessibility in both appearances and restore focus', async ({
  page,
}) => {
  await page.goto('/');
  await page.locator('#demo').click();
  await page.setViewportSize({ width: 390, height: 844 });
  for (const theme of ['light', 'dark']) {
    await chooseAppearance(page, theme);
    await openSoundSettings(page);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await openProfiles(page);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.getByRole('button', { name: 'Sonic 1 Saved profile' }).click();
    await closeProfiles(page);
    await page.getByRole('button', { name: 'Close sound settings', exact: true }).click();
    await expect(page.locator('#sound-settings')).toBeFocused();
    await page.getByRole('button', { name: 'Remote', exact: true }).click();
    for (const selector of ['.adjust-choices button', '.remote-readouts dt']) {
      expect(
        await page
          .locator(selector + ' use')
          .evaluateAll((uses) =>
            uses.every((use) => document.querySelector(use.getAttribute('href'))?.childElementCount > 0),
          ),
      ).toBe(true);
    }
    await page.getByRole('button', { name: 'Choose input', exact: true }).click();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.locator('#remote-sources [data-source="5"]').click();
    await page.keyboard.press('Escape');
    await expect(page.locator('#remote-source-value')).toHaveText('Bluetooth');
    await expect(page.locator('#remote-inputs-open')).toBeFocused();
    await page.getByRole('button', { name: 'Controls', exact: true }).click();
  }
});

test('small phone, landscape and reduced-motion layouts keep recovery and readable controls reachable', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.locator('#demo').click();
  for (const size of [
    { width: 375, height: 812 },
    { width: 812, height: 375 },
  ]) {
    await page.setViewportSize(size);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await showChooser(page);
    await page.getByRole('button', { name: 'Choose soundbar', exact: true }).scrollIntoViewIfNeeded();
    await expect(page.getByRole('button', { name: 'Choose soundbar', exact: true })).toBeEnabled();
    if (await page.locator('#details-dialog').evaluate((el) => el.open)) await page.keyboard.press('Escape');
    await openSoundSettings(page);
    await expect(page.getByRole('switch', { name: 'Night mode', exact: true })).toBeEnabled();
    await page.keyboard.press('Escape');
  }
  await page.setViewportSize({ width: 375, height: 812 });
  await openSoundSettings(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(page.locator('#sound-dialog')).not.toBeVisible();
  await expect(page.locator('#tone-heading')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Controls', exact: true })).toBeFocused();
});

test('profile panel exposes pending confirmation locally without pretending a write is confirmed', async ({
  page,
}) => {
  await mockBluetooth(page, { noReports: true });
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await openProfiles(page);
  await page.getByRole('button', { name: 'Default Uncalibrated', exact: true }).click();
  await expect(page.locator('#profiles-dialog .dialog-feedback')).toBeEmpty();
  await expect(page.getByRole('button', { name: 'Default Uncalibrated', exact: true })).toHaveAttribute(
    'aria-busy',
    'true',
  );
  await expect(page.getByRole('button', { name: 'Default Uncalibrated', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await expect(page.locator('#profiles-dialog .dialog-feedback')).toContainText('No confirmation', {
    timeout: 7000,
  });
});
