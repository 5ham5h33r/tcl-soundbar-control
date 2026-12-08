// Keep keyboard focus visible without retaining a ring after a pointer click.
document.addEventListener(
  'pointerdown',
  () => {
    document.documentElement.dataset.input = 'pointer';
  },
  { capture: true },
);
document.addEventListener(
  'keydown',
  (event) => {
    if (!event.altKey && !event.ctrlKey && !event.metaKey)
      document.documentElement.dataset.input = 'keyboard';
  },
  { capture: true },
);
