import { test, expect } from '@playwright/test';
import { mockBluetooth } from './helpers/bluetooth.js';

test('Compact requests only window resizing and restores Auto without reconnecting', async ({ page }) => {
  const modes = [];
  let reject = false;
  await mockBluetooth(page);
  await page.route('**/app-info.json', (route) =>
    route.fulfill({
      json: {
        appId: 'tcl-s55h-control',
        browserApp: true,
        version: '0.6.0',
        windowControls: true,
        windowToken: 'test-window-token',
      },
    }),
  );
  await page.route('**/window-layout', (route) => {
    expect(route.request().headers()['x-app-token']).toBe('test-window-token');
    modes.push(route.request().postDataJSON());
    return route.fulfill({
      status: reject ? 409 : 200,
      json: reject ? { error: 'The app window is not ready.' } : { mode: modes.at(-1).mode },
    });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#volume-value')).toHaveText('24');
  await expect(page.getByRole('button', { name: 'Disconnect', exact: true })).toBeEnabled();
  const before = await page.evaluate(() => JSON.stringify(window.testWrites));
  await page.getByRole('button', { name: 'Compact', exact: true }).click();
  await expect.poll(() => modes.at(-1)).toEqual({ mode: 'compact' });
  await page.getByRole('button', { name: 'Compact', exact: true }).click();
  await expect.poll(() => modes.at(-1)).toEqual({ mode: 'auto' });
  expect(await page.evaluate(() => JSON.stringify(window.testWrites))).toBe(before);
  expect(await page.evaluate(() => window.testPickerCount)).toBe(1);
  reject = true;
  await page.getByRole('button', { name: 'Compact', exact: true }).click();
  await expect(page.locator('#layout-feedback')).toContainText('The app window is not ready.');
  await expect(page.locator('body')).toHaveAttribute('data-density', 'compact');
});

test('pending commands preserve focus and brightness, then slide to the reported mode', async ({ page }) => {
  await mockBluetooth(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#eq-value')).toHaveText('Standard');
  await expect(page.locator('#demo')).toBeHidden();
  const music = page.getByRole('button', { name: 'Music', exact: true });
  await expect(music).toBeEnabled();
  await page.evaluate(() => {
    window.testPendingWrite = new Promise((resolve) => {
      window.releaseTestWrite = resolve;
    });
  });
  await music.focus();
  await page.keyboard.press('Enter');
  await expect(music).toHaveAttribute('aria-busy', 'true');
  await expect(music).toBeFocused();
  await expect(page.locator('#modes [aria-pressed="true"]')).toHaveText('Standard');
  for (const selector of ['#sources button', '#modes button', '#effects .switch', '#bass', '#volume']) {
    for (const value of await page
      .locator(selector)
      .evaluateAll((els) => els.map((e) => getComputedStyle(e).opacity)))
      expect(value).toBe('1');
  }
  const writes = await page.evaluate(() => window.testWrites.length);
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => window.testWrites.length)).toBe(writes);
  await page.evaluate(() => {
    window.releaseTestWrite();
    window.testPendingWrite = null;
  });
  await expect(music).toHaveAttribute('aria-pressed', 'true');
  await expect(music).toBeFocused();
  await expect
    .poll(async () =>
      page.locator('#modes').evaluate((track) => {
        const a = track.querySelector('.selection-indicator').getBoundingClientRect();
        const b = track.querySelector('[aria-pressed="true"]').getBoundingClientRect();
        return Math.abs(a.left - b.left) < 1 && Math.abs(a.width - b.width) < 1;
      }),
    )
    .toBe(true);
  await page.locator('#bass').fill('3');
  await page.locator('#bass').dispatchEvent('change');
  const reset = page.getByRole('button', { name: 'Reset bass to 0', exact: true });
  await expect(reset).toBeEnabled();
  await reset.click();
  await expect(page.locator('#bass-value')).toHaveText('0');
  await expect(reset).toBeDisabled();
  expect(
    await page.evaluate(() => window.testWrites.some((x) => x[3] === 1 && x[9] === 4 && x[11] === 0)),
  ).toBe(true);
});

test('switch hover stays inside the track and reduced motion disables sliding', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try demo', exact: true }).click();
  await expect(page.locator('#message')).toContainText('No soundbar commands are sent');
  const control = page.getByRole('switch', { name: 'Night mode', exact: true });
  for (const theme of ['light', 'dark']) {
    await page.locator('#appearance').selectOption(theme);
    await control.hover();
    await expect(control).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    expect(await control.evaluate((el) => getComputedStyle(el, '::before').height)).toBe('22px');
    await control.click();
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: 'Music', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Music', exact: true })).toHaveAttribute(
    'aria-busy',
    'false',
  );
  await expect(page.locator('#modes .selection-indicator')).toHaveCSS('transition-duration', '0s');
});

test('an unconfirmed mode clears its pending marker without inventing a selected value', async ({ page }) => {
  await mockBluetooth(page, { noReports: true });
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  const music = page.getByRole('button', { name: 'Music', exact: true });
  await music.click();
  await expect(music).toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('#message')).toContainText('No confirmation', { timeout: 7000 });
  await expect(music).toHaveAttribute('aria-busy', 'false');
  await expect(music).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#eq-value')).toHaveText('--');
});
