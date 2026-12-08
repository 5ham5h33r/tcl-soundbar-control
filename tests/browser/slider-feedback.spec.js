import { test, expect } from '@playwright/test';
import { mockBluetooth } from './helpers/bluetooth.js';

test('slider holds the requested volume through stale reports and settles only on confirmation', async ({
  page,
}) => {
  await mockBluetooth(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  const slider = page.locator('#volume');
  await expect(page.locator('#volume-value')).toHaveText('24');
  await expect(page.locator('#volume')).not.toHaveClass(/write-locked/);
  await page.evaluate(() => {
    window.testPendingWrite = new Promise((resolve) => (window.releaseWrite = resolve));
    window.volumeFrames = [];
    window.volumeObserver = new MutationObserver(() =>
      window.volumeFrames.push(document.querySelector('#volume-value').textContent),
    );
    window.volumeObserver.observe(document.querySelector('#volume-value'), {
      childList: true,
      characterData: true,
      subtree: true,
    });
    const slider = document.querySelector('#volume');
    slider.focus();
    slider.value = '38';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    window.reportTestState({ volume: 24 });
  });
  await expect(slider).toHaveValue('38');
  await expect(page.locator('#volume-value')).toHaveText('38');
  await slider.dispatchEvent('change');
  await page.locator('#volume').blur();
  await page.evaluate(() => window.reportTestState({ volume: 24 }));
  await expect(slider).toHaveValue('38');
  await expect(slider).toHaveAttribute('aria-busy', 'true');
  await expect(slider).toHaveAttribute('aria-valuetext', '38, waiting for soundbar');
  await expect(page.locator('#volume-value')).toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('#remote-volume-value')).toHaveText('24 / 100');
  await expect(page.locator('#message')).toBeEmpty();
  await page.evaluate(() => window.releaseWrite());
  await expect(slider).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('#volume-value')).toHaveText('38');
  await expect(page.locator('#remote-volume-value')).toHaveText('38 / 100');
  await expect(page.locator('#message')).toBeEmpty();
  expect(await page.evaluate(() => window.volumeFrames.every((value) => value === '38'))).toBe(true);
  // A focused slider must still follow later external device changes.
  await slider.focus();
  await page.evaluate(() => window.reportTestState({ volume: 41 }));
  await expect(slider).toHaveValue('41');
  await expect(page.locator('#volume-value')).toHaveText('41');
});

test('missing slider confirmation restores the reported volume and shows a warning', async ({ page }) => {
  await mockBluetooth(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#volume-value')).toHaveText('24');
  await expect(page.locator('#volume')).not.toHaveClass(/write-locked/);
  await page.evaluate(() => (window.testSuppressReports = true));
  await page.locator('#volume').fill('38');
  await expect(page.locator('#volume-value')).toHaveText('38');
  await expect(page.locator('#message')).toBeEmpty();
  await expect(page.locator('#message')).toContainText('No confirmation for volume yet', {
    timeout: 7000,
  });
  await expect(page.locator('#volume')).toHaveValue('24');
  await expect(page.locator('#volume-value')).toHaveText('24');
  await expect(page.locator('#volume')).not.toHaveClass(/write-locked/);
  await expect(page.locator('#volume-value')).toHaveAttribute('aria-busy', 'false');
});

test('a failed slider write shows the failure and clears its requested value on disconnect', async ({
  page,
}) => {
  await mockBluetooth(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.locator('#volume-value')).toHaveText('24');
  await expect(page.locator('#volume')).not.toHaveClass(/write-locked/);
  await page.evaluate(() => (window.testWriteFailure = true));
  await page.locator('#volume').fill('38');
  await expect(page.locator('#message')).toContainText('GATT write failed');
  await expect(page.locator('#volume-value')).toHaveText('--');
  await expect(page.locator('#volume')).toBeDisabled();
  await expect(page.locator('#volume')).toHaveValue('0');
  await expect(page.locator('#volume-value')).toHaveAttribute('aria-busy', 'false');
});
