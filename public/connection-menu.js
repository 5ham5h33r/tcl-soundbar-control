const trigger = document.querySelector('#connection-options');
const popover = document.querySelector('#connection-popover');
const select = document.querySelector('#select-soundbar');
function positionMenu() {
  const rect = trigger.getBoundingClientRect();
  popover.style.left = Math.max(12, Math.min(rect.right - 200, innerWidth - 212)) + 'px';
  popover.style.top = Math.max(12, Math.min(rect.bottom + 6, innerHeight - 66)) + 'px';
}
popover.addEventListener('beforetoggle', (event) => {
  if (event.newState === 'open') positionMenu();
});
popover.addEventListener('toggle', (event) => {
  if (event.newState === 'open') select.focus();
});
trigger.addEventListener('keydown', (event) => {
  if (event.key !== 'ArrowDown') return;
  event.preventDefault();
  popover.showPopover();
  select.focus();
});
select.addEventListener('click', () => {
  popover.hidePopover();
  trigger.focus();
  // Reuse the explicit picker action in this click's user activation.
  document.querySelector('#choose-soundbar').click();
});
window.addEventListener('resize', () => {
  if (popover.matches(':popover-open')) positionMenu();
});
window.addEventListener(
  'scroll',
  () => {
    if (popover.matches(':popover-open')) popover.hidePopover();
  },
  { passive: true },
);
