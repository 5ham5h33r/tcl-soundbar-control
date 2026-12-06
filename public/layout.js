// Layout preferences are independent of the soundbar connection.
const button = document.querySelector('#density-toggle');
const key = 'soundbar-density';
function apply(value) {
  const compact = value === 'compact';
  document.body.dataset.density = compact ? 'compact' : 'auto';
  button.setAttribute('aria-pressed', String(compact));
  button.title = compact ? 'Use a layout that adapts to your window' : 'Use the phone-style layout';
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
