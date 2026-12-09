import { chooseAppearance } from './helpers/appearance.js';
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.beforeEach(async ({ page }) => {
  await page.route('**/app-info.json', (route) => route.fulfill({ json: {} }));
  await page.addInitScript(() => {
    window.appearancePickerCalls = 0;
    Object.defineProperty(navigator, 'bluetooth', {
      configurable: true,
      value: {
        requestDevice() {
          window.appearancePickerCalls++;
          throw new Error('Unexpected Bluetooth picker');
        },
      },
    });
  });
});

test('System follows OS changes, while explicit choices persist and preserve control state', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  const appearance = page.locator('#appearance');
  const root = page.locator('html');
  await expect(appearance).toHaveValue('system');
  await expect(root).toHaveAttribute('data-theme', 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#202020');
  await page.getByRole('button', { name: 'Try demo', exact: true }).click();
  await page.locator('#sources [data-source="5"]').click();
  await page.locator('#volume').fill('31');
  await page.locator('#volume').dispatchEvent('change');
  await page.getByRole('switch', { name: 'Night mode', exact: true }).click();
  await page.locator('#density-toggle').click();
  await page.getByRole('button', { name: 'Remote', exact: true }).click();
  await chooseAppearance(page, 'light');
  await expect(root).toHaveAttribute('data-theme', 'light');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(root).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('#remote-source-value')).toHaveText('Bluetooth');
  await expect(page.locator('#remote-volume-value')).toHaveText('31 / 100');
  await expect(page.locator('.handset [data-toggle="night"]')).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(appearance).toHaveValue('light');
  await expect(root).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('#remote-view')).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-density', 'compact');
  await chooseAppearance(page, 'dark');
  await page.reload();
  await expect(appearance).toHaveValue('dark');
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await chooseAppearance(page, 'system');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(root).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(appearance).toHaveValue('system');
  expect(await page.evaluate(() => window.appearancePickerCalls)).toBe(0);
});

test('appearance changes sync across windows and recover from cleared or invalid preferences', async ({
  page,
  context,
}) => {
  await page.goto('/');
  const other = await context.newPage();
  await other.goto('/');
  await chooseAppearance(page, 'dark');
  await expect(other.getByRole('combobox', { name: 'Appearance', exact: true })).toHaveValue('dark');
  await expect(other.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.evaluate(() => localStorage.clear());
  await expect(other.getByRole('combobox', { name: 'Appearance', exact: true })).toHaveValue('system');
  await page.evaluate(() => localStorage.setItem('soundbar-appearance', 'invalid'));
  await page.reload();
  await expect(page.locator('#appearance')).toHaveValue('system');
});

test('appearance remains usable when local storage is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => {
      throw new DOMException('Blocked', 'SecurityError');
    };
    Storage.prototype.setItem = () => {
      throw new DOMException('Blocked', 'SecurityError');
    };
  });
  await page.goto('/');
  await chooseAppearance(page, 'dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await chooseAppearance(page, 'light');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('both appearances keep disconnected controls, help and details accessible', async ({ page }) => {
  test.setTimeout(60_000); // Six accessibility scans share resources with the parallel UI suite.
  await page.goto('/');
  for (const theme of ['light', 'dark']) {
    await chooseAppearance(page, theme);
    await expect(page.getByRole('button', { name: 'Choose soundbar', exact: true })).toBeEnabled();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    for (const [opener, closer] of [
      ['Connection help', 'Close connection help'],
      ['Device & connection details', 'Close device details'],
    ]) {
      await page.getByRole('button', { name: opener, exact: true }).click();
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      await page.getByRole('button', { name: closer, exact: true }).click();
    }
  }
});

test('compact appearance stays small, supports keyboard and Escape, and preserves state', async ({
  page,
}) => {
  await page.goto('/');
  await page.locator('#demo').click();
  await page.setViewportSize({ width: 398, height: 672 });
  const trigger = page.getByRole('button', { name: 'Appearance', exact: true });
  await expect(page.locator('#appearance')).toBeHidden();
  expect(await trigger.boundingBox()).toMatchObject({ width: 44, height: 44 });
  await trigger.focus();
  await page.keyboard.press('Enter');
  const popover = page.locator('#appearance-popover');
  await expect(popover).toBeVisible();
  await expect(popover.getByRole('button', { name: 'System', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(popover).toBeHidden();
  await expect(trigger).toBeFocused();
  await trigger.click();
  const darkOption = popover.getByRole('button', { name: 'Dark', exact: true });
  await darkOption.focus();
  // A delayed open notification must not steal focus after the user moves it.
  await popover.evaluate((element) =>
    element.dispatchEvent(new ToggleEvent('toggle', { oldState: 'closed', newState: 'open' })),
  );
  await expect(darkOption).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(popover).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute('title', 'Appearance: Dark');
  await expect(page.locator('#status-text')).toHaveText('Demo mode');
  await trigger.click();
  await popover.getByRole('button', { name: 'Dark', exact: true }).click();
  await expect(popover).toBeHidden();
  await trigger.click();
  await page.locator('#volume-heading').click();
  await expect(popover).toBeHidden();
  await page.reload();
  await expect(trigger).toHaveAttribute('title', 'Appearance: Dark');
  expect(await page.evaluate(() => window.appearancePickerCalls)).toBe(0);
});
