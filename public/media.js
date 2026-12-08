import { desktopInfo } from './host.js';

const panel = document.querySelector('#now-playing');
const pcControls = document.querySelector('#pc-playback');
const soundbarControls = document.querySelector('#soundbar-playback');
const options = document.querySelector('#media-options');
const preference = document.querySelector('#show-now-playing');
const status = document.querySelector('#media-settings-status');
const feedback = document.querySelector('#media-feedback');
const artwork = document.querySelector('#media-artwork');
const placeholder = document.querySelector('#media-artwork-placeholder');
const buttons = [...pcControls.querySelectorAll('button')];
const key = 'soundbar-now-playing';
let enabled = true;
let info = null;
let session = null;
let timer = null;
let request = null;
let generation = 0;
let busy = false;
let lastArtwork = null;
let preview = document.body.classList.contains('is-preview');

try {
  enabled = localStorage.getItem(key) !== 'false';
} catch {
  /* The choice still works in memory. */
}
preference.checked = enabled;
function allowed() {
  return Boolean(info?.mediaControls && enabled && !preview && !document.hidden);
}
function render() {
  const visible = Boolean(allowed() && session);
  panel.hidden = !visible;
  pcControls.hidden = !visible;
  soundbarControls.hidden = visible;
  document.body.dataset.mediaVisible = String(visible);
  for (const button of buttons) {
    const action =
      button.id === 'pc-play-pause' ? (session?.playing ? 'pause' : 'play') : button.dataset.media;
    button.disabled = !visible || busy || !session?.controls?.[action];
  }
  pcControls.setAttribute('aria-busy', String(busy));
  if (!visible) {
    feedback.textContent = '';
    return;
  }
  document.querySelector('#media-app').textContent = session.app;
  document.querySelector('#media-title').textContent = session.title;
  document.querySelector('#media-title').title = session.title;
  document.querySelector('#media-artist').textContent = session.artist || '';
  document.querySelector('#media-artist').title = session.artist || '';
  document.querySelector('#media-spotify').toggleAttribute('hidden', session.app !== 'Spotify');
  document.querySelector('#media-generic').toggleAttribute('hidden', session.app === 'Spotify');
  const play = document.querySelector('#pc-play-pause');
  play.querySelector('use').setAttribute('href', session.playing ? '#i-pause' : '#i-play');
  play.setAttribute('aria-label', (session.playing ? 'Pause' : 'Play') + ' on this PC');
  play.title = play.getAttribute('aria-label');
  const art =
    typeof session.artwork === 'string' && session.artwork.startsWith('data:image/png;base64,')
      ? session.artwork
      : null;
  if (art !== lastArtwork) {
    lastArtwork = art;
    artwork.hidden = true;
    placeholder.hidden = false;
    if (art) artwork.src = art;
    else artwork.removeAttribute('src');
  }
}
artwork.addEventListener('load', () => {
  artwork.hidden = false;
  placeholder.hidden = true;
});
artwork.addEventListener('error', () => {
  artwork.hidden = true;
  placeholder.hidden = false;
});
async function refresh() {
  clearTimeout(timer);
  if (!allowed()) {
    render();
    return;
  }
  const ticket = ++generation;
  request?.abort();
  const controller = new AbortController();
  request = controller;
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch('/media-session', {
      headers: { 'X-App-Token': info.mediaToken },
      signal: controller.signal,
      cache: 'no-store',
    });
    const data = await response.json();
    if (ticket !== generation) return;
    if (!response.ok) throw new Error(data.error || 'Windows media is unavailable.');
    const next = data.session?.id && data.session?.title ? data.session : null;
    if (next?.id !== session?.id) feedback.textContent = '';
    session = next;
    status.textContent = session ? '' : 'No active player on this PC.';
    render();
  } catch (error) {
    if (ticket !== generation) return;
    session = null;
    status.textContent = 'Windows media is unavailable right now.';
    render();
  } finally {
    clearTimeout(timeout);
    if (ticket === generation && allowed()) timer = setTimeout(refresh, 1500);
  }
}
function reset() {
  ++generation;
  request?.abort();
  clearTimeout(timer);
  session = null;
  feedback.textContent = '';
  render();
  if (allowed()) refresh();
}
for (const button of buttons) {
  button.addEventListener('click', async () => {
    if (!allowed() || !session || busy || button.disabled) return;
    const selected = session.id;
    const action =
      button.id === 'pc-play-pause' ? (session.playing ? 'pause' : 'play') : button.dataset.media;
    busy = true;
    feedback.textContent = '';
    render();
    try {
      const response = await fetch('/media-command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-App-Token': info.mediaToken },
        body: JSON.stringify({ sessionId: selected, action }),
        signal: AbortSignal.timeout(5000),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'The player did not respond. Try again.');
      if (allowed()) await refresh();
    } catch (error) {
      if (allowed() && session?.id === selected)
        feedback.textContent =
          error.name === 'TimeoutError' ? 'The player took too long to respond. Try again.' : error.message;
    } finally {
      busy = false;
      render();
    }
  });
}
preference.addEventListener('change', () => {
  enabled = preference.checked;
  try {
    localStorage.setItem(key, String(enabled));
  } catch {
    /* In-memory choice still works. */
  }
  reset();
});
window.addEventListener('storage', (event) => {
  if (event.key !== key && event.key !== null) return;
  enabled = event.newValue !== 'false';
  preference.checked = enabled;
  reset();
});
document.addEventListener('visibilitychange', reset);
new MutationObserver(() => {
  const next = document.body.classList.contains('is-preview');
  if (next === preview) return;
  preview = next;
  reset();
}).observe(document.body, { attributes: true, attributeFilter: ['class'] });
desktopInfo.then((value) => {
  info = value;
  options.hidden = !info?.mediaControls;
  reset();
});
