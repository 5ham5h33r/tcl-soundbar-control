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
    document.querySelectorAll('button[data-appearance]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.appearance === preference));
    });
    const trigger = document.querySelector('#appearance-toggle');
    if (trigger) trigger.title = 'Appearance: ' + preference[0].toUpperCase() + preference.slice(1);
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
    apply(preference);
    const trigger = document.querySelector('#appearance-toggle');
    const popover = document.querySelector('#appearance-popover');
    function positionPopover() {
      const rect = trigger.getBoundingClientRect();
      popover.style.left = Math.max(12, Math.min(rect.right - 196, innerWidth - 208)) + 'px';
      popover.style.bottom = Math.max(12, innerHeight - rect.top + 8) + 'px';
    }
    popover.addEventListener('beforetoggle', (event) => {
      if (event.newState === 'open') positionPopover();
    });
    document.querySelectorAll('button[data-appearance]').forEach((button) => {
      button.addEventListener('click', () => {
        select.value = button.dataset.appearance;
        select.dispatchEvent(new Event('change', { bubbles: true }));
        popover.hidePopover();
        trigger.focus();
      });
    });
    popover.addEventListener('toggle', (event) => {
      if (
        event.newState === 'open' &&
        popover.matches(':popover-open') &&
        !popover.contains(document.activeElement)
      ) {
        popover.querySelector('button[aria-pressed=true]').focus();
      }
    });
    window.addEventListener('resize', () => {
      if (!popover.matches(':popover-open')) return;
      if (trigger.checkVisibility()) positionPopover();
      else popover.hidePopover();
    });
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
