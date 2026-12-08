import { test, expect } from '@playwright/test';
import { mockBluetooth } from './helpers/bluetooth.js';
import { chooseAppearance } from './helpers/appearance.js';

test('relative volume and next-track commands stay quiet after switching views and waiting', async ({
  page,
}) => {
  await mockBluetooth(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Disconnect', exact: true })).toBeEnabled();
  await page.clock.install();
  await page.locator('#dashboard-view [data-control="volumeUp"]').click();
  await page.clock.runFor(600);
  await expect(page.locator('#volume-value')).toHaveText('25');
  await page.getByRole('button', { name: 'Remote', exact: true }).click();
  await page.locator('[data-remote-step="1"]').click();
  await page.clock.runFor(600);
  await expect(page.locator('#remote-volume-value')).toHaveText('26 / 100');
  await page.getByRole('button', { name: 'Controls', exact: true }).click();
  await page.clock.fastForward(5000);
  await expect(page.locator('#message')).toBeEmpty();
  await page.getByRole('button', { name: 'Bluetooth Wireless audio', exact: true }).click();
  await page.clock.runFor(600);
  await page.locator('#soundbar-playback [data-control="next"]').click();
  await page.clock.runFor(600);
  await page.clock.fastForward(5000);
  await expect(page.locator('#message')).toBeEmpty();
  await expect(page.locator('#control-feedback')).toBeEmpty();
});

test('muted icon stays beside Volume without overlapping Input and pointer clicks leave no focus ring', async ({
  page,
}) => {
  await mockBluetooth(page);
  await page.setViewportSize({ width: 398, height: 629 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Disconnect', exact: true })).toBeEnabled();
  await page.locator('#mute').click();
  await expect(page.locator('#mute')).toHaveAttribute('aria-pressed', 'true');
  for (const theme of ['light', 'dark']) {
    await chooseAppearance(page, theme);
    const geometry = await page.evaluate(() => {
      const icon = document.querySelector('.display-muted-state svg').getBoundingClientRect();
      const input = document.querySelector('.listening-state .display-label').getBoundingClientRect();
      const heading = document.querySelector('#volume-heading').getBoundingClientRect();
      return { right: icon.right, input: input.left, height: heading.height };
    });
    expect(geometry.right + 8).toBeLessThanOrEqual(geometry.input);
    expect(geometry.height).toBeLessThan(24);
  }
  await page.locator('#mute').click();
  await expect(page.locator('#mute')).toHaveAttribute('aria-pressed', 'false');
  expect(await page.locator('#mute').evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('none');
  await page.keyboard.press('Tab');
  await expect(page.locator('#power')).toBeFocused();
  expect(await page.locator('#power').evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');
  await expect(page.locator('.display-muted-state')).toBeHidden();
});
