import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mockBluetooth } from './helpers/bluetooth.js';
import { chooseAppearance } from './helpers/appearance.js';

test('Connect dropdown fits both views and themes in the tray and expanded layouts', async ({ page }) => {
  test.setTimeout(90000);
  await mockBluetooth(page, { remembered: true });
  await page.goto('/');
  for (const size of [
    { width: 380, height: 640 },
    { width: 398, height: 629 },
    { width: 1280, height: 720 },
  ]) {
    await page.setViewportSize(size);
    for (const theme of ['light', 'dark']) {
      await chooseAppearance(page, theme);
      for (const view of ['controls', 'remote']) {
        await page.locator(`button[data-view="${view}"]`).click();
        const rects = await page.evaluate(() => {
          const r = (s) => document.querySelector(s).getBoundingClientRect().toJSON();
          return {
            view: r('.view-switch'),
            expand: r('#density-toggle'),
            connect: r('#connect'),
            options: r('#connection-options'),
            overflow: document.documentElement.scrollWidth - innerWidth,
          };
        });
        expect(rects.overflow).toBeLessThanOrEqual(0);
        expect(rects.connect.width).toBeGreaterThanOrEqual(44);
        expect(rects.options.width).toBe(26);
        expect(rects.options.height).toBeGreaterThanOrEqual(44);
        expect(rects.options.right).toBeLessThanOrEqual(size.width - 11);
        expect(rects.connect.right).toBeCloseTo(rects.options.left, 0);
        if (size.width < 520) {
          expect(rects.view.right + 6).toBeLessThanOrEqual(rects.expand.left);
          expect(rects.expand.right + 7).toBeLessThanOrEqual(rects.connect.left);
        }
        await page.locator('#connection-options').click();
        await expect(page.getByRole('button', { name: 'Select soundbar', exact: true })).toBeVisible();
        const menu = await page.locator('#connection-popover').boundingBox();
        expect(menu.x).toBeGreaterThanOrEqual(0);
        expect(menu.x + menu.width).toBeLessThanOrEqual(size.width);
        if (size.width === 398)
          await page.screenshot({ path: `.research/connect-menu/${view}-${theme}.png` });
        await page.keyboard.press('Escape');
      }
    }
  }
});

test('dropdown supports keyboard, Escape, outside dismissal, and the explicit picker', async ({ page }) => {
  await mockBluetooth(page, { remembered: true });
  await page.setViewportSize({ width: 398, height: 629 });
  await page.goto('/');
  const trigger = page.getByRole('button', { name: 'Connection options', exact: true });
  await trigger.focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('button', { name: 'Select soundbar', exact: true })).toBeFocused();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.locator('#volume-heading').click();
  await expect(page.locator('#connection-popover')).toBeHidden();
  await trigger.click();
  await page.getByRole('button', { name: 'Select soundbar', exact: true }).click();
  await expect(page.locator('#volume-value')).toHaveText('24');
  await expect(page.locator('#connection-popover')).toBeHidden();
  expect(await page.evaluate(() => window.testPickerCount)).toBe(1);
  await trigger.click();
  await page.getByRole('button', { name: 'Select soundbar', exact: true }).click();
  await expect(page.locator('#volume-value')).toHaveText('24');
  expect(await page.evaluate(() => window.testPickerCount)).toBe(2);
});

test('Select soundbar stays usable during a stalled Connect and cancels the old attempt', async ({
  page,
}) => {
  await mockBluetooth(page, { remembered: true });
  await page.goto('/');
  await page.evaluate(() => {
    window.testPendingConnection = new Promise((resolve) => {
      window.releaseOldConnection = resolve;
    });
  });
  await page.locator('#connect').click();
  await expect(page.locator('#connect')).toBeDisabled();
  await expect(page.locator('#connection-options')).toBeEnabled();
  await page.locator('#connection-options').click();
  await expect(page.getByRole('button', { name: 'Select soundbar', exact: true })).toBeEnabled();
  await page.evaluate(() => {
    window.testPendingConnection = null;
  });
  await page.getByRole('button', { name: 'Select soundbar', exact: true }).click();
  await expect(page.locator('#volume-value')).toHaveText('24');
  await page.evaluate(() => window.releaseOldConnection());
  await expect(page.locator('#status-text')).toHaveText('Connected');
  await expect(page.locator('#message')).toBeEmpty();
  expect(await page.evaluate(() => window.testPickerCount)).toBe(2);
});
