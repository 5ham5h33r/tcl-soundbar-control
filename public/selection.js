// One moving selection surface per group; selected values still follow reports.
const tracks = [...document.querySelectorAll('.view-switch, #modes, .adjust-choices')];
let frame;
function update() {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    for (const track of tracks) {
      const selected = track.querySelector('button[aria-pressed="true"]');
      let indicator = track.querySelector('.selection-indicator');
      if (!indicator) {
        indicator = document.createElement('span');
        indicator.className = 'selection-indicator';
        indicator.setAttribute('aria-hidden', 'true');
        track.classList.add('selection-track');
        track.append(indicator);
      }
      const visible = selected && track.getBoundingClientRect().width > 0;
      indicator.hidden = !visible;
      if (!visible) continue;
      const parent = track.getBoundingClientRect();
      const target = selected.getBoundingClientRect();
      indicator.style.width = target.width + 'px';
      indicator.style.height = target.height + 'px';
      indicator.style.transform = `translate(${target.left - parent.left - track.clientLeft}px, ${target.top - parent.top - track.clientTop}px)`;
      if (!track.dataset.indicatorReady)
        requestAnimationFrame(() => {
          track.dataset.indicatorReady = 'true';
        });
    }
  });
}
const changes = new MutationObserver(update);
const sizes = new ResizeObserver(update);
for (const track of tracks) {
  changes.observe(track, {
    subtree: true,
    attributes: true,
    attributeFilter: ['aria-pressed'],
    childList: true,
  });
  sizes.observe(track);
}
window.addEventListener('resize', update);
update();
