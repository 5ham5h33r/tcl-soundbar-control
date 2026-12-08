import { desktopInfo } from './host.js';

// Layout preferences are independent of the soundbar connection.
const button = document.querySelector('#density-toggle');
const key = 'soundbar-density';
const chooser = document.querySelector('#choose-soundbar');
const chooserHome = chooser.parentElement;
const chooserDock = document.querySelector('#compact-connection');
const detailsDialog = document.querySelector('#details-dialog');
function placeChooser() {
  const compact = document.body.dataset.density === 'compact' || innerWidth <= 520;
  document.body.classList.toggle('compact-ui', compact);
  // Keep an open dialog stable when the window is resized; return the same
  // action to the expanded header after closing it.
  if (!compact && detailsDialog.open && chooser.parentElement === chooserDock) return;
  const target = compact ? chooserDock : chooserHome;
  if (chooser.parentElement !== target) {
    const focused = chooser.contains(document.activeElement);
    target.append(chooser);
    if (focused) (compact ? document.querySelector('#details-toggle') : chooser).focus();
  }
  chooserDock.hidden = !compact;
}
detailsDialog.addEventListener('close', placeChooser);
chooser.addEventListener('click', () => {
  if (detailsDialog.open) detailsDialog.close();
});
let nativeWindow = false;
let layoutTicket = 0;
let resizing = Promise.resolve();
const feedback = document.querySelector('#layout-feedback');
function compactPresentation() {
  return document.body.dataset.density === 'compact' || (nativeWindow && innerWidth <= 520);
}
function updateSizeAction() {
  const compact = compactPresentation();
  button.querySelector('span').textContent = compact ? 'Expand' : 'Compact';
  button.querySelector('use').setAttribute('href', compact ? '#i-expand' : '#i-compact');
  button.title = nativeWindow
    ? compact
      ? 'Expand the app window'
      : 'Use a small app window'
    : compact
      ? 'Use the full page width'
      : 'Use a phone-sized page layout';
}
desktopInfo.then((info) => {
  nativeWindow = Boolean(info?.windowControls);
  document.querySelector('#tray-help').hidden = !info?.browserApp;
  updateSizeAction();
});
window.addEventListener('resize', () => {
  updateSizeAction();
  placeChooser();
});
function resizeApp(mode) {
  const ticket = ++layoutTicket;
  feedback.hidden = true;
  resizing = resizing
    .catch(() => {})
    .then(async () => {
      const info = await desktopInfo;
      if (ticket !== layoutTicket || !info?.windowControls) return;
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
          feedback.textContent = error.message;
          feedback.hidden = false;
        }
      }
    });
}
function apply(value, resize = false) {
  const compact = value === 'compact';
  document.body.dataset.density = compact ? 'compact' : 'auto';
  updateSizeAction();
  placeChooser();
  if (resize) resizeApp(compact ? 'compact' : 'auto');
}
let initial = 'auto';
try {
  initial = localStorage.getItem(key) ?? initial;
} catch {
  /* Storage is optional. */
}
// The tray launcher owns initial window placement. Restore only page preferences here;
// requesting a resize during navigation races Windows registering the browser window.
feedback.hidden = true;
apply(initial);
button.addEventListener('click', () => {
  const next = compactPresentation() ? 'auto' : 'compact';
  apply(next, true);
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
