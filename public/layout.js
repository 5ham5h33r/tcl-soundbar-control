import { desktopInfo } from './host.js';

// Layout preferences are independent of the soundbar connection.
const button = document.querySelector('#density-toggle');
const key = 'soundbar-density';
let layoutTicket = 0;
let resizing = Promise.resolve();
function resizeApp(mode) {
  const ticket = ++layoutTicket;
  resizing = resizing
    .catch(() => {})
    .then(async () => {
      const info = await desktopInfo;
      if (ticket !== layoutTicket || !info?.windowControls) return;
      const feedback = document.querySelector('#layout-feedback');
      feedback.hidden = true;
      try {
        const response = await fetch('/window-layout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-App-Token': info.windowToken },
          body: JSON.stringify({ mode }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'The app window could not be resized.');
      } catch (error) {
        if (ticket === layoutTicket) {
          feedback.textContent = error.message + ' The compact page layout still works.';
          feedback.hidden = false;
        }
      }
    });
}
function apply(value) {
  const compact = value === 'compact';
  document.body.dataset.density = compact ? 'compact' : 'auto';
  button.setAttribute('aria-pressed', String(compact));
  button.title = compact
    ? 'Restore the previous window size and Auto layout'
    : 'Use a small phone-shaped window';
  resizeApp(compact ? 'compact' : 'auto');
}
let initial = 'auto';
try {
  initial = localStorage.getItem(key) ?? initial;
} catch {
  /* Storage is optional. */
}
apply(initial);
button.addEventListener('click', () => {
  const next = document.body.dataset.density === 'compact' ? 'auto' : 'compact';
  apply(next);
  try {
    localStorage.setItem(key, next);
  } catch {
    /* Layout still works without storage. */
  }
});
window.addEventListener('storage', (event) => {
  if (event.key === key) apply(event.newValue);
});

const soundPanel = document.querySelector('#sound-adjustments');
const panelHome = soundPanel.parentElement;
const soundDialog = document.querySelector('#sound-dialog');
const soundOpener = document.querySelector('#sound-settings');
const shell = document.querySelector('.app-shell');
function placeSoundPanel() {
  const style = getComputedStyle(shell);
  const small = shell.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) <= 760;
  const closing = !small && soundDialog.open;
  if (closing) soundDialog.close();
  const target = small ? document.querySelector('#sound-dialog-content') : panelHome;
  if (soundPanel.parentElement !== target) target.append(soundPanel);
  if (closing) document.querySelector('button[data-view="' + document.body.dataset.view + '"]')?.focus();
}
placeSoundPanel();
new ResizeObserver(placeSoundPanel).observe(shell);
soundOpener.addEventListener('click', () => soundDialog.showModal());
document
  .querySelectorAll('.profiles-open')
  .forEach((button) =>
    button.addEventListener('click', () => document.querySelector('#profiles-dialog').showModal()),
  );
document
  .querySelectorAll('.sound-info-open')
  .forEach((button) =>
    button.addEventListener('click', () => document.querySelector('#sound-info').showModal()),
  );

document
  .querySelector('#remote-inputs-open')
  .addEventListener('click', () => document.querySelector('#input-dialog').showModal());
