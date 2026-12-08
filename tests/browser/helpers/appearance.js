export async function chooseAppearance(page, value) {
  const select = page.locator('#appearance');
  if (await select.isVisible()) await select.selectOption(value);
  else {
    await page.locator('#appearance-toggle').click();
    await page.locator(`#appearance-popover [data-appearance="${value}"]`).click();
  }
}
export async function showChooser(page) {
  await page.waitForFunction(() => {
    const compact = document.body.dataset.density === 'compact' || innerWidth <= 520;
    return (
      (document.querySelector('#choose-soundbar').parentElement.id === 'compact-connection') === compact ||
      document.querySelector('#details-dialog').open
    );
  });
  if (!(await page.locator('#choose-soundbar').isVisible())) await page.locator('#details-toggle').click();
}
