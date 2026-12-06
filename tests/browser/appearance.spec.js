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
  const appearance = page.getByRole('combobox', { name: 'Appearance', exact: true });
  const root = page.locator('html');
  await expect(appearance).toHaveValue('system');
  await expect(root).toHaveAttribute('data-theme', 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#191a1d');
  await page.getByRole('button', { name: 'Preview controls', exact: true }).click();
  await page.locator('#sources [data-source="5"]').click();
  await page.locator('#volume').fill('31');
  await page.locator('#volume').dispatchEvent('change');
  await page.getByRole('switch', { name: 'Night mode', exact: true }).click();
  await page.getByRole('button', { name: 'Compact', exact: true }).click();
  await page.getByRole('button', { name: 'Remote', exact: true }).click();
  await appearance.selectOption('light');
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
  await appearance.selectOption('dark');
  await page.reload();
  await expect(appearance).toHaveValue('dark');
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await appearance.selectOption('system');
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
  await page.getByRole('combobox', { name: 'Appearance', exact: true }).selectOption('dark');
  await expect(other.getByRole('combobox', { name: 'Appearance', exact: true })).toHaveValue('dark');
  await expect(other.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.evaluate(() => localStorage.clear());
  await expect(other.getByRole('combobox', { name: 'Appearance', exact: true })).toHaveValue('system');
  await page.evaluate(() => localStorage.setItem('soundbar-appearance', 'invalid'));
  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Appearance', exact: true })).toHaveValue('system');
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
  await page.getByRole('combobox', { name: 'Appearance', exact: true }).selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('combobox', { name: 'Appearance', exact: true }).selectOption('light');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('both appearances keep disconnected controls, help and details accessible', async ({ page }) => {
  await page.goto('/');
  for (const theme of ['light', 'dark']) {
    await page.getByRole('combobox', { name: 'Appearance', exact: true }).selectOption(theme);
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
