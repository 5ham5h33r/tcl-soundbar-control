import { showChooser } from './helpers/appearance.js';
import { chooseAppearance } from './helpers/appearance.js';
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
    if (state === 'demo') {
      await page.setViewportSize({ width: 1280, height: 720 });
      if ((await page.locator('body').getAttribute('data-density')) === 'compact')
        await page.locator('#density-toggle').click();
      await page.locator('#demo').click();
    }
    for (const size of [
      { width: 397, height: 604 },
      { width: 397, height: 672 },
      { width: 380, height: 640 },
      { width: 410, height: 680 },
    ]) {
      await page.setViewportSize(size);
      for (const compact of [false, true]) {
        const density = page.locator('#density-toggle');
        if ((await page.locator('body').getAttribute('data-density')) !== (compact ? 'compact' : 'auto'))
          await density.click();
        for (const theme of ['light', 'dark']) {
          await chooseAppearance(page, theme);
          for (const view of ['controls', 'remote']) {
            await page.locator(`button[data-view="${view}"]`).click();
            await fits(page);
            await targets(
              page,
              '.view-tools button, #choose-soundbar, #connect, #help-toggle, #details-toggle, #demo, #appearance-toggle',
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

test('tray full volume stays readable and pending commands stay quiet', async ({ page }) => {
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
  await expect(page.locator('#control-feedback')).toBeEmpty();
  await expect(music).toBeInViewport();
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
  await showChooser(page);
  const chooser = page.getByRole('button', { name: 'Choose soundbar', exact: true });
  await expect(chooser).toBeEnabled();
  await chooser.focus();
  await expect(chooser).toBeFocused();
  await targets(page, '#choose-soundbar');
  await page.keyboard.press('Escape');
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
    await chooseAppearance(page, theme);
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
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.locator('#demo').click();
  await page.setViewportSize({ width: 397, height: 480 });
  expect(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight)).toBe(true);
  await page.locator('#sound-settings').scrollIntoViewIfNeeded();
  await expect(page.locator('#sound-settings')).toBeInViewport();
  await page.locator('#sound-settings').click();
  await expect(page.locator('#sound-dialog')).toBeVisible();
});

test('growing the tray window does not bring scrolling back at a layout breakpoint', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  await page.locator('#demo').click();
  for (const compact of [false, true]) {
    if ((await page.locator('body').getAttribute('data-density')) !== (compact ? 'compact' : 'auto'))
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

test('unavailable Bluetooth leaves readable help and manual recovery in compact view', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: undefined }),
  );
  await page.setViewportSize({ width: 397, height: 672 });
  await page.goto('/');
  await expect(page.locator('#message')).toContainText('Chrome or Edge');
  await fits(page);
  await page.setViewportSize({ width: 380, height: 640 });
  await expect(page.locator('#message')).toBeInViewport();
  await showChooser(page);
  await expect(page.getByRole('button', { name: 'Choose soundbar', exact: true })).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(page.locator('#demo')).toBeHidden();
  await page.locator('#help-toggle').click();
  await expect(page.locator('#help-panel')).toBeVisible();
});

test('compact header separates actions and utilities sit at the bottom without a demo entry', async ({
  page,
}) => {
  await mockBluetooth(page);
  await page.goto('/');
  for (const compact of [false, true]) {
    if ((await page.locator('body').getAttribute('data-density')) !== (compact ? 'compact' : 'auto'))
      await page.locator('#density-toggle').click();
    for (const size of [
      { width: 397, height: 604 },
      { width: 398, height: 672 },
      { width: 380, height: 640 },
      { width: 410, height: 840 },
    ]) {
      await page.setViewportSize(size);
      for (const view of ['controls', 'remote']) {
        await page.locator(`button[data-view="${view}"]`).click();
        const layout = await page.evaluate(() => {
          const rect = (selector) => document.querySelector(selector).getBoundingClientRect();
          const connect = rect('#connect'),
            expand = rect('#density-toggle'),
            footer = rect('.utility-bar');
          return {
            rowAlignment: Math.abs(expand.top + expand.height / 2 - (connect.top + connect.height / 2)),
            toolbarHeight: rect('.toolbar').height,
            actionsFollowView: rect('.view-switch').right <= expand.left && expand.right + 7 <= connect.left,
            connectionFits: connect.right <= innerWidth - 11,
            footerGap: innerHeight - footer.bottom,
            headingClip: getComputedStyle(document.querySelector('h1')).clipPath,
          };
        });
        await expect(page.locator('#choose-soundbar')).toBeHidden();
        const themeTarget = await page.locator('#appearance-toggle').boundingBox();
        expect(themeTarget.width).toBe(44);
        expect(themeTarget.height).toBe(44);
        expect(layout.rowAlignment).toBeLessThanOrEqual(1);
        expect(layout.actionsFollowView).toBe(true);
        expect(layout.connectionFits).toBe(true);
        expect(layout.toolbarHeight).toBeLessThanOrEqual(48);
        expect(layout.footerGap).toBeGreaterThanOrEqual(0);
        expect(layout.footerGap).toBeLessThanOrEqual(12);
        expect(layout.headingClip).toBe('inset(50%)');
        await expect(page.locator('#status-text')).toHaveText('Not connected');
        await expect(page.locator('#demo')).toBeHidden();
        await fits(page);
      }
    }
  }
});

test('compact manual recovery uses the same chooser and returns it in expanded view', async ({ page }) => {
  await mockBluetooth(page, { remembered: true, autoReconnect: true });
  await page.setViewportSize({ width: 398, height: 672 });
  await page.goto('/');
  await page.locator('#connect').click();
  await expect(page.getByRole('button', { name: 'Disconnect', exact: true })).toBeEnabled();
  await page.evaluate(() => (window.recoveryChooser = document.querySelector('#choose-soundbar')));
  await page.evaluate(() => {
    window.testPendingConnection = new Promise(() => {});
    window.testAdvertisingOff = true;
    window.disconnectTestDevice();
  });
  await expect(page.locator('#status-text')).toHaveText('Reconnecting...');
  await showChooser(page);
  const chooser = page.getByRole('button', { name: 'Choose soundbar', exact: true });
  await expect(chooser).toBeEnabled();
  await page.evaluate(() => {
    window.testPendingConnection = null;
    window.testAdvertisingOff = false;
  });
  await chooser.click();
  await expect(page.locator('#details-dialog')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Disconnect', exact: true })).toBeEnabled();
  expect(await page.evaluate(() => window.testPickerCount)).toBe(2);
  expect(
    await page.evaluate(() => window.recoveryChooser === document.querySelector('#choose-soundbar')),
  ).toBe(true);
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(chooser).toBeVisible();
  await expect(page.locator('.connection-feedback #choose-soundbar')).toBeVisible();
});
