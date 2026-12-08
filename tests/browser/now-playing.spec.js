import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mockBluetooth } from './helpers/bluetooth.js';
import { chooseAppearance } from './helpers/appearance.js';

function song(overrides = {}) {
  return {
    id: 'observed-session',
    app: 'Spotify',
    title: 'Old Town Road',
    artist: 'Lil Nas X',
    artwork: null,
    playing: true,
    controls: { play: true, pause: true, next: true, previous: false },
    ...overrides,
  };
}
async function media(page, { native = true, ...state } = {}) {
  const data = { session: song(), commands: [], reads: 0, failure: false, commandFailure: false, ...state };
  await page.route('**/app-info.json', (route) =>
    route.fulfill({
      json: {
        browserApp: native,
        windowControls: false,
        version: '1.0.0',
        mediaControls: native,
        mediaToken: 'media-test-token',
      },
    }),
  );
  await page.route('**/media-session', (route) => {
    data.reads++;
    expect(route.request().headers()['x-app-token']).toBe('media-test-token');
    return route.fulfill(
      data.failure
        ? { status: 503, json: { error: 'Unavailable' } }
        : { json: { available: true, session: data.session } },
    );
  });
  await page.route('**/media-command', (route) => {
    const command = route.request().postDataJSON();
    data.commands.push(command);
    if (data.commandFailure)
      return route.fulfill({ status: 409, json: { error: 'The media player changed. Try again.' } });
    if (data.session && ['play', 'pause'].includes(command.action))
      data.session.playing = command.action === 'play';
    return route.fulfill({ json: { accepted: true } });
  });
  return data;
}

test('PC playback works on AUX and never sends Bluetooth transport packets', async ({ page }) => {
  await mockBluetooth(page);
  const data = await media(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect soundbar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Disconnect', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'AUX 3.5 mm input', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Disconnect', exact: true })).toBeEnabled();
  await expect(page.locator('#media-title')).toHaveText('Old Town Road');
  await expect(page.locator('#media-spotify')).toBeVisible();
  await expect(page.locator('#soundbar-playback')).toBeHidden();
  const before = await page.evaluate(() => JSON.stringify(window.testWrites));
  await page.getByRole('button', { name: 'Pause on this PC', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Play on this PC', exact: true })).toBeEnabled();
  expect(data.commands).toEqual([{ sessionId: 'observed-session', action: 'pause' }]);
  expect(await page.evaluate(() => JSON.stringify(window.testWrites))).toBe(before);
  await expect(page.locator('#message')).toBeEmpty();
  await expect(page.getByRole('button', { name: 'Previous track on this PC', exact: true })).toBeDisabled();
});

test('live panel fits small native and laptop windows in both themes without shrinking targets', async ({
  page,
}) => {
  await mockBluetooth(page);
  await media(page, {
    session: song({ title: 'A very long track title '.repeat(12), artist: 'A long artist name '.repeat(10) }),
  });
  await page.goto('/');
  await expect(page.locator('#now-playing')).toBeVisible();
  for (const size of [
    { width: 398, height: 629 },
    { width: 390, height: 844 },
    { width: 1280, height: 720 },
    { width: 1024, height: 640 },
  ]) {
    await page.setViewportSize(size);
    for (const theme of ['light', 'dark']) {
      await chooseAppearance(page, theme);
      const bounds = await page.evaluate(() => ({
        w: innerWidth,
        h: innerHeight,
        sw: document.documentElement.scrollWidth,
        sh: document.documentElement.scrollHeight,
      }));
      expect(bounds.sw).toBeLessThanOrEqual(bounds.w);
      expect(bounds.sh).toBeLessThanOrEqual(bounds.h);
      for (const box of await page
        .locator('#pc-playback button')
        .evaluateAll((els) =>
          els.map((el) => ({ w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height })),
        )) {
        expect(box.w).toBeGreaterThanOrEqual(44);
        expect(box.h).toBeGreaterThanOrEqual(44);
      }
      await page.getByRole('button', { name: 'Remote', exact: true }).click();
      expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(true);
      await page.getByRole('button', { name: 'Controls', exact: true }).click();
    }
  }
});

test('empty sessions hide the panel, recover when a player appears, and render metadata as text', async ({
  page,
}) => {
  const data = await media(page, { session: null });
  await page.goto('/');
  await expect(page.locator('#now-playing')).toBeHidden();
  data.session = song({ title: '<img src=x onerror=alert(1)>', artist: '' });
  await expect(page.locator('#media-title')).toHaveText('<img src=x onerror=alert(1)>');
  await expect(page.locator('#media-title img')).toHaveCount(0);
  await expect(page.locator('#media-artwork-placeholder')).toBeVisible();
  data.session = null;
  await expect(page.locator('#now-playing')).toBeHidden();
  await expect(page.locator('#soundbar-playback')).toBeVisible();
});

test('optional preference persists and Demo never controls a real PC player', async ({ page }) => {
  const data = await media(page);
  await page.goto('/');
  await expect(page.locator('#now-playing')).toBeVisible();
  await page.locator('#details-toggle').click();
  await page.locator('#show-now-playing').uncheck();
  await expect(page.locator('#now-playing')).toBeHidden();
  await page.reload();
  await expect(page.locator('#now-playing')).toBeHidden();
  await page.locator('#details-toggle').click();
  await expect(page.locator('#show-now-playing')).not.toBeChecked();
  await page.locator('#show-now-playing').check();
  await page.keyboard.press('Escape');
  await expect(page.locator('#now-playing')).toBeVisible();
  await page.locator('#demo').click();
  await expect(page.locator('#now-playing')).toBeHidden();
  expect(data.commands).toEqual([]);
  await page.locator('#demo').click();
  await expect(page.locator('#now-playing')).toBeVisible();
});

test('unavailable Windows sessions and rejected commands recover without automatic action retries', async ({
  page,
}) => {
  const data = await media(page, { failure: true });
  await page.goto('/');
  await expect(page.locator('#now-playing')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Connect soundbar', exact: true })).toBeEnabled();
  data.failure = false;
  await expect(page.locator('#now-playing')).toBeVisible();
  data.commandFailure = true;
  await page.getByRole('button', { name: 'Pause on this PC', exact: true }).click();
  await expect(page.locator('#media-feedback')).toContainText('player changed');
  expect(data.commands).toHaveLength(1);
  data.session = null;
  await expect(page.locator('#now-playing')).toBeHidden();
  expect(data.commands).toHaveLength(1);
});

test('browser-only mode makes no Windows media requests and PC panel passes accessibility checks', async ({
  page,
}) => {
  const data = await media(page, { native: false });
  await page.goto('/');
  await expect(page.locator('#media-options')).toBeHidden();
  expect(data.reads).toBe(0);
  await page.unroute('**/app-info.json');
  await page.route('**/app-info.json', (route) =>
    route.fulfill({ json: { mediaControls: true, mediaToken: 'media-test-token' } }),
  );
  await page.reload();
  await expect(page.locator('#now-playing')).toBeVisible();
  for (const theme of ['light', 'dark']) {
    await chooseAppearance(page, theme);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
});
