import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { openSoundSettings } from './helpers/panels.js';

test.beforeEach(async ({ page }) => {
  // Layout checks use simulated state even when a desktop host is already running.
  await page.route('**/app-info.json', (route) =>
    route.fulfill({ json: { app: 'tcl-soundbar-control', version: '0.2.0' } }),
  );
  await page.addInitScript(() => {
    window.layoutPickerCalls = 0;
    Object.defineProperty(navigator, 'bluetooth', {
      configurable: true,
      value: {
        requestDevice() {
          window.layoutPickerCalls++;
          throw new Error('Layout preview must not open Bluetooth.');
        },
      },
    });
  });
});

async function preview(page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Preview controls', exact: true }).click();
  await expect(page.locator('#status-text')).toHaveText('Preview mode');
}

async function density(page, compact) {
  const toggle = page.getByRole('button', { name: 'Compact', exact: true });
  if ((await toggle.getAttribute('aria-pressed')) !== String(compact)) await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', String(compact));
  await expect(page.locator('body')).toHaveAttribute('data-density', compact ? 'compact' : 'auto');
}

test('manual chooser remains visible and keyboard reachable while a connection is pending', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const device = new EventTarget();
    device.name = 'tcl_TESTS55H_CONTROL';
    device.gatt = {
      connected: false,
      connect() {
        window.layoutConnectionStarted = true;
        return new Promise(() => {});
      },
      disconnect() {},
    };
    Object.defineProperty(navigator, 'bluetooth', {
      configurable: true,
      value: { requestDevice: async () => device },
    });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await page.waitForFunction(() => window.layoutConnectionStarted);
  await expect(page.locator('#status-text')).toHaveText('Connecting...');
  const chooser = page.getByRole('button', { name: 'Choose soundbar', exact: true });
  await expect(chooser).toBeVisible();
  await expect(chooser).toBeEnabled();
  await chooser.focus();
  await expect(chooser).toBeFocused();
});

test('Compact is a labeled toggle and its preference survives reloads independently of view', async ({
  page,
}) => {
  await preview(page);
  await density(page, false);
  await density(page, true);
  await page.getByRole('button', { name: 'Remote', exact: true }).click();
  await page.reload();
  await expect(page.locator('#remote-view')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Compact', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('body')).toHaveAttribute('data-density', 'compact');
  await density(page, false);
  await page.reload();
  await expect(page.locator('#remote-view')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Compact', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await expect(page.locator('body')).toHaveAttribute('data-density', 'auto');
  expect(await page.evaluate(() => window.layoutPickerCalls)).toBe(0);
});

test('density and view changes preserve the same preview source, volume, and effects', async ({ page }) => {
  await preview(page);
  await page.locator('#sources [data-source="5"]').click();
  await expect(page.locator('#source-summary')).toHaveText('Bluetooth selected');
  await page.locator('#volume').fill('31');
  await page.locator('#volume').dispatchEvent('change');
  await expect(page.locator('#volume-value')).toHaveText('31');
  await page.getByRole('switch', { name: 'Night mode', exact: true }).click();
  await expect(page.getByRole('switch', { name: 'Night mode', exact: true })).toBeChecked();

  for (const compact of [true, false]) {
    await density(page, compact);
    await page.getByRole('button', { name: 'Remote', exact: true }).click();
    await expect(page.locator('#remote-source-value')).toHaveText('Bluetooth');
    await expect(page.locator('#remote-volume-value')).toHaveText('31 / 100');
    await expect(page.locator('.handset [data-toggle="night"]')).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Controls', exact: true }).click();
    await expect(page.locator('#sources [data-source="5"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#volume-value')).toHaveText('31');
    await openSoundSettings(page);
    await expect(page.getByRole('switch', { name: 'Night mode', exact: true })).toBeChecked();
    await expect(page.locator('#status-text')).toHaveText('Preview mode');
    if (await page.locator('#sound-dialog').evaluate((el) => el.open))
      await page.getByRole('button', { name: 'Close sound settings', exact: true }).click();
  }
  expect(await page.evaluate(() => window.layoutPickerCalls)).toBe(0);
});

test('Auto fits target windows and Compact uses a readable phone layout without horizontal overflow', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await preview(page);
  for (const appearance of ['light', 'dark']) {
    await page.getByRole('combobox', { name: 'Appearance', exact: true }).selectOption(appearance);
    for (const size of [
      { width: 1280, height: 720 },
      { width: 1024, height: 640 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(size);
      for (const compact of [false, true]) {
        await density(page, compact);
        for (const view of ['Controls', 'Remote']) {
          await page.getByRole('button', { name: view, exact: true }).click();
          const overflow = await page.evaluate(() => ({
            horizontal: document.documentElement.scrollWidth > innerWidth,
            vertical: document.documentElement.scrollHeight > innerHeight,
          }));
          expect(overflow.horizontal, JSON.stringify({ size, compact, view })).toBe(false);
          if (!compact) expect(overflow.vertical, JSON.stringify({ size, compact, view })).toBe(false);
          else {
            expect(
              await page.locator('.app-shell').evaluate((el) => el.getBoundingClientRect().width),
            ).toBeLessThanOrEqual(430);
            await page.getByRole('button', { name: 'Exit preview', exact: true }).scrollIntoViewIfNeeded();
          }
          await expect(page.getByRole('button', { name: 'Exit preview', exact: true })).toBeInViewport();
          if (view === 'Controls')
            await expect(
              page.getByRole('button', {
                name: size.width <= 816 || compact ? /Sound settings/ : /^AI Sonic profiles/,
              }),
            ).toBeInViewport();
          else {
            await expect(page.locator('.handset-brand')).toBeInViewport();
            await expect(page.locator('#remote-view .remote-dts')).toBeInViewport();
          }
        }
      }
    }
  }
  // Check a wider fallback font when the Windows UI fonts are unavailable.
  await page.setViewportSize({ width: 390, height: 844 });
  await density(page, false);
  await page.getByRole('button', { name: 'Remote', exact: true }).click();
  await page.route('**/fallback-font-test.css', (route) =>
    route.fulfill({
      contentType: 'text/css',
      body: 'body, .remote-readouts dd { font-family: Arial, sans-serif; }',
    }),
  );
  await page.addStyleTag({ url: '/fallback-font-test.css' });
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(true);
});

test('both preview views pass accessibility checks in Auto and Compact', async ({ page }) => {
  // This matrix runs eight full accessibility audits in one test.
  test.setTimeout(60_000);
  await preview(page);
  for (const appearance of ['light', 'dark']) {
    await page.getByRole('combobox', { name: 'Appearance', exact: true }).selectOption(appearance);
    for (const compact of [false, true]) {
      await density(page, compact);
      for (const view of ['Controls', 'Remote']) {
        await page.getByRole('button', { name: view, exact: true }).click();
        const result = await new AxeBuilder({ page }).analyze();
        expect(result.violations, JSON.stringify({ compact, view })).toEqual([]);
      }
    }
  }
});
