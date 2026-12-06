export async function openSoundSettings(page) {
  const opener = page.getByRole('button', { name: 'Sound settings', exact: false });
  if ((await opener.isVisible()) && !(await page.locator('#sound-dialog').evaluate((el) => el.open)))
    await opener.click();
}
export async function openProfiles(page) {
  if (!(await page.getByRole('button', { name: /^AI Sonic profiles/ }).isVisible()))
    await openSoundSettings(page);
  await page.getByRole('button', { name: /^AI Sonic profiles/ }).click();
}
export async function closeProfiles(page) {
  await page.getByRole('button', { name: 'Close AI Sonic profiles', exact: true }).click();
}
