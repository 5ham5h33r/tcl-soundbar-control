// Layout preferences are independent of the soundbar connection.
const button = document.querySelector('#density-toggle');
const key = 'soundbar-density';
function apply(value) {
  const compact = value === 'compact';
  document.body.dataset.density = compact ? 'compact' : 'auto';
  button.setAttribute('aria-pressed', String(compact));
  button.title = compact ? 'Use a layout that adapts to your window' : 'Use a compact layout';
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
