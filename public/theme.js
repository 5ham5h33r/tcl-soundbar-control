// Run before the stylesheet to restore appearance before the first paint.
(() => {
  const key = 'soundbar-appearance';
  const system = window.matchMedia('(prefers-color-scheme: dark)');
  const root = document.documentElement;
  const normalize = (value) => (['light', 'dark'].includes(value) ? value : 'system');
  let preference = 'system';
  try {
    preference = normalize(localStorage.getItem(key));
  } catch {
    // Appearance still works when browser storage is unavailable.
  }
  function apply(value) {
    preference = normalize(value);
    const theme = preference === 'system' ? (system.matches ? 'dark' : 'light') : preference;
    root.classList.add('appearance-changing');
    root.dataset.theme = theme;
    root.dataset.appearance = preference;
    document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#202020' : '#f3f3f3';
    const select = document.querySelector('#appearance');
    if (select) select.value = preference;
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('appearance-changing')));
  }
  apply(preference);
  system.addEventListener('change', () => {
    if (preference === 'system') apply(preference);
  });
  window.addEventListener('storage', (event) => {
    if (event.key === key || event.key === null) apply(event.newValue);
  });
  document.addEventListener('DOMContentLoaded', () => {
    const select = document.querySelector('#appearance');
    select.value = preference;
    select.addEventListener('change', () => {
      apply(select.value);
      try {
        localStorage.setItem(key, preference);
      } catch {
        // The selection works for this window even without persistence.
      }
    });
  });
})();
