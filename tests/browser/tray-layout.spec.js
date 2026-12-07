import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mockBluetooth } from './helpers/bluetooth.js';
import { openSoundSettings, openProfiles, closeProfiles } from './helpers/panels.js';

async function fits(page) {
  const overflow = await page.evaluate(() => ({
    x: document.documentElement.scrollWidth - innerWidth,
    y: document.documentElement.scrollHeight - innerHeight,
  }));
  expect(overflow.x).toBeLessThanOrEqual(0);
  expect(overflow.y).toBeLessThanOrEqual(0);
  await expect(page.locator('.utility-bar')).toBeInViewport({ ratio: 1 });
}

async function targets(page, selector) {
  const controls = await page.locator(selector).evaluateAll((elements) =>
    elements
      .filter((el) => el.checkVisibility())
      .map((el) => {
        const r = el.getBoundingClientRect();
        const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return {
          name: el.getAttribute('aria-label') || el.textContent.trim(),
          width: r.width,
          height: r.height,
          reachable: el.contains(top),
        };
      }),
  );
  for (const control of controls) {
    expect(control.width, control.name).toBeGreaterThanOrEqual(44);
    expect(control.height, control.name).toBeGreaterThanOrEqual(44);
    expect(control.reachable, control.name).toBe(true);
  }
}

test('tray-sized Controls and Remote fit both palettes and densities with readable primary targets', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 397, height: 672 });
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'bluetooth', {
      configurable: true,
      value: {
        requestDevice() {
          throw new Error('Layout test never opens Bluetooth.');
        },
      },
    }),
  );
  await page.goto('/');
  for (const state of ['disconnected', 'demo']) {
    if (state === 'demo') await page.locator('#demo').click();
    for (const size of [
      { width: 397, height: 672 },
      { width: 380, height: 640 },
      { width: 410, height: 680 },
    ]) {
      await page.setViewportSize(size);
      for (const compact of [false, true]) {
        const density = page.locator('#density-toggle');
        if ((await density.getAttribute('aria-pressed')) !== String(compact)) await density.click();
        for (const theme of ['light', 'dark']) {
          await page.locator('#appearance').selectOption(theme);
          for (const view of ['controls', 'remote']) {
            await page.locator(`button[data-view="${view}"]`).click();
            await fits(page);
            await targets(
              page,
              '.view-tools button, #choose-soundbar, #connect, #help-toggle, #details-toggle, #demo, #appearance',
            );
            if (view === 'controls') {
              await targets(
                page,
                '#sources button, #modes button, .volume-actions button, .volume-scale button, #sound-settings',
              );
              const labels = await page.locator('#sources button, #modes button').evaluateAll((els) =>
                els.map((el) => ({
                  font: parseFloat(getComputedStyle(el).fontSize),
                  icon: el.querySelector('svg').getBoundingClientRect().width,
                })),
              );
              for (const label of labels) {
                expect(label.font).toBeGreaterThanOrEqual(13);
                expect(label.icon).toBeGreaterThanOrEqual(18);
              }
            } else {
              await expect(page.locator('.handset-brand')).toBeInViewport();
              await targets(
                page,
                '.adjust-choices button, #remote-inputs-open, #remote-view .profiles-open, .remote-dts .switch',
              );
              expect(
                await page.locator('.handset-stage').evaluate((el) => el.getBoundingClientRect().height),
              ).toBe(457);
            }
          }
        }
      }
    }
  }
});

test('tray feedback and full volume remain visible during a confirmed or pending command', async ({
  page,
}) => {
  await page.setViewportSize({ width: 397, height: 672 });
  await mockBluetooth(page);
  await page.goto('/');
  await page.locator('#connect').click();
  await expect(page.locator('#status-text')).toHaveText('Connected');
  await page.locator('#volume').fill('100');
  await page.locator('#volume').dispatchEvent('change');
  await expect(page.locator('#volume-value')).toHaveText('100');
  await fits(page);
  expect(
    await page
      .locator('.volume-max')
      .evaluate(
        (el) =>
          el.getBoundingClientRect().right <
          document.querySelector('.readout-source').getBoundingClientRect().left,
      ),
  ).toBe(true);
  const music = page.getByRole('button', { name: 'Music', exact: true });
  await expect(music).toBeEnabled();
  await page.evaluate(() => {
    window.testPendingWrite = new Promise((resolve) => {
      window.releaseTrayWrite = resolve;
    });
  });
  await music.focus();
  await page.keyboard.press('Enter');
  await expect(music).toHaveAttribute('aria-busy', 'true');
  await expect(music).toBeFocused();
  await expect(page.locator('#control-feedback')).toBeInViewport();
  await fits(page);
  await page.evaluate(() => {
    window.releaseTrayWrite();
    window.testPendingWrite = null;
  });
  await expect(music).toHaveAttribute('aria-pressed', 'true');
  await fits(page);
});

test('tray connection recovery stays accessible while connecting', async ({ page }) => {
  await page.setViewportSize({ width: 397, height: 672 });
  await mockBluetooth(page);
  await page.goto('/');
  await page.evaluate(() => {
    window.testPendingConnection = new Promise(() => {});
  });
  await page.locator('#connect').click();
  await expect(page.locator('#status-text')).toHaveText('Connecting...');
  const chooser = page.getByRole('button', { name: 'Choose soundbar', exact: true });
  await expect(chooser).toBeEnabled();
  await chooser.focus();
  await expect(chooser).toBeFocused();
  await targets(page, '#choose-soundbar');
  await fits(page);
});

test('tray dialogs, keyboard recovery and both appearances pass accessibility checks', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 397, height: 672 });
  await mockBluetooth(page);
  await page.goto('/');
  await page.locator('#connect').click();
  await expect(page.getByRole('button', { name: 'Disconnect', exact: true })).toBeEnabled();
  for (const theme of ['light', 'dark']) {
    await page.locator('#appearance').selectOption(theme);
    const writes = await page.evaluate(() => JSON.stringify(window.testWrites));
    for (const view of ['controls', 'remote']) {
      await page.locator(`button[data-view="${view}"]`).click();
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      await fits(page);
    }
    await page.locator('button[data-view="controls"]').click();
    await openSoundSettings(page);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await targets(page, '#sound-dialog .switch, #sound-dialog .range, #sound-dialog .tone-reset');
    await page.keyboard.press('Escape');
    await expect(page.locator('#sound-settings')).toBeFocused();
    await openProfiles(page);
    await closeProfiles(page);
    if (await page.locator('#sound-dialog').evaluate((el) => el.open)) await page.keyboard.press('Escape');
    expect(await page.evaluate(() => JSON.stringify(window.testWrites))).toBe(writes);
    await fits(page);
  }
});

test('shorter windows keep normal scrolling instead of clipping controls', async ({ page }) => {
  await page.setViewportSize({ width: 397, height: 480 });
  await page.goto('/');
  await page.locator('#demo').click();
  expect(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight)).toBe(true);
  await page.locator('#sound-settings').scrollIntoViewIfNeeded();
  await expect(page.locator('#sound-settings')).toBeInViewport();
  await page.locator('#sound-settings').click();
  await expect(page.locator('#sound-dialog')).toBeVisible();
});

test('growing the tray window does not bring scrolling back at a layout breakpoint', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 397, height: 672 });
  await page.goto('/');
  await page.locator('#demo').click();
  for (const compact of [false, true]) {
    if ((await page.locator('#density-toggle').getAttribute('aria-pressed')) !== String(compact))
      await page.locator('#density-toggle').click();
    for (const height of [640, 672, 760, 761, 840, 900, 901]) {
      await page.setViewportSize({ width: 397, height });
      for (const view of ['controls', 'remote']) {
        await page.locator(`button[data-view="${view}"]`).click();
        await fits(page);
      }
    }
  }
});

test('unavailable Bluetooth leaves a readable warning and a working demo recovery', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: undefined }),
  );
  await page.setViewportSize({ width: 397, height: 672 });
  await page.goto('/');
  await expect(page.locator('#message')).toContainText('Chrome or Edge');
  await fits(page);
  await page.setViewportSize({ width: 380, height: 640 });
  await expect(page.locator('#message')).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Choose soundbar', exact: true })).toBeEnabled();
  await page.locator('#demo').scrollIntoViewIfNeeded();
  await page.locator('#demo').click();
  await expect(page.locator('#status-text')).toHaveText('Demo mode');
  await fits(page);
});
