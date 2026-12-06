import { Soundbar } from './bluetooth.js';
import { PreviewSoundbar } from './demo.js';
import { SOURCES, MODES } from './protocol.js';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const hardware = new Soundbar();
let remote = hardware;
let preview = false;
let busy = false;
let noticeTimer = null;
let pending = null;

const effects = [
  { key: 'night', label: 'Night mode', detail: 'Keep quieter moments clear' },
  { key: 'surround', label: 'Surround Enhance', detail: 'A wider listening experience' },
  { key: 'dialogue', label: 'Dialogue Enhance', detail: 'Bring voices forward' },
  { key: 'dts', label: 'DTS Virtual:X', detail: 'Virtual surround processing' },
];
const icon = (name) => '<svg aria-hidden="true"><use href="#i-' + name + '"/></svg>';
$('#sources').innerHTML = SOURCES.map(
  (source) =>
    '<button class="source-button" data-source="' +
    source.id +
    '" aria-pressed="false" disabled>' +
    icon(source.icon).replace('<svg ', '<svg class="source-icon" ') +
    '<svg class="source-check" aria-hidden="true"><use href="#i-check"/></svg><strong>' +
    source.name +
    '</strong><small>' +
    source.detail +
    '</small></button>',
).join('');
$('#modes').innerHTML = MODES.map(
  (mode) =>
    '<button class="mode-button" data-eq="' +
    mode.id +
    '" aria-pressed="false" disabled>' +
    mode.name +
    '</button>',
).join('');
$('#effects').innerHTML = effects
  .map(
    (effect) =>
      '<div class="effect-row"><div><strong id="label-' +
      effect.key +
      '">' +
      effect.label +
      '</strong><small>' +
      effect.detail +
      '</small></div><button class="switch" role="switch" aria-checked="false" aria-labelledby="label-' +
      effect.key +
      '" data-toggle="' +
      effect.key +
      '" data-unknown="true" disabled></button></div>',
  )
  .join('');
$('#profiles').innerHTML = [0, 1, 2, 3]
  .map(
    (id) =>
      '<button class="profile-button" data-profile="' +
      id +
      '" aria-pressed="false" disabled>' +
      (id === 0 ? 'Default' : 'Sonic ' + id) +
      '<span>' +
      (id === 0 ? 'Uncalibrated' : 'Saved profile') +
      '</span></button>',
  )
  .join('');

function message(text, kind = '') {
  $('#message').textContent = text;
  $('#message').className = 'message ' + kind;
}
function previewMessage() {
  message('Preview mode · Changes are simulated. No Bluetooth device is connected.', 'preview');
}
function render() {
  const state = remote.state;
  const connected = remote.status === 'connected';
  const enabled = connected && !busy;
  $('#status-text').textContent = preview
    ? 'Preview mode'
    : connected
      ? 'Connected'
      : remote.status === 'connecting'
        ? 'Connecting...'
        : 'Not connected';
  $('#connection-status').className = 'status-pill ' + (preview ? 'preview' : connected ? 'connected' : '');
  $('#connect').disabled = busy || remote.status === 'connecting';
  $('#connect').classList.toggle('disconnect', connected && !preview);
  $('#connect span').textContent = preview
    ? 'Connect real soundbar'
    : connected
      ? 'Disconnect'
      : remote.status === 'connecting'
        ? 'Connecting...'
        : 'Connect soundbar';
  $('#device-description').textContent = preview
    ? 'A preview. Your soundbar is untouched.'
    : connected
      ? 'Connected directly from this browser.'
      : 'Direct Bluetooth. No account needed.';
  $('#demo').textContent = preview ? 'Exit preview' : 'Preview controls';
  $('#demo').disabled = busy || (!preview && remote.status !== 'disconnected');
  $('#footer-mode').textContent = preview ? 'Preview · Simulated controls' : 'Independent TCL S55H remote';
  document.body.classList.toggle('is-preview', preview);
  $$(
    '[data-setting], [data-control], [data-source], [data-eq], [data-toggle], [data-profile], #refresh, #pairing',
  ).forEach((element) => {
    element.disabled = !enabled;
  });
  for (const name of ['volume', 'bass', 'treble']) {
    const known = Number.isFinite(state[name]);
    $('#' + name + '-value').textContent = known
      ? (name !== 'volume' && state[name] > 0 ? '+' : '') + state[name]
      : '--';
    if (document.activeElement !== $('#' + name)) $('#' + name).value = known ? state[name] : 0;
  }
  $$('[data-source]').forEach((element) =>
    element.setAttribute('aria-pressed', String(Number(element.dataset.source) === state.source)),
  );
  $$('[data-eq]').forEach((element) =>
    element.setAttribute('aria-pressed', String(Number(element.dataset.eq) === state.eq)),
  );
  $$('[data-profile]').forEach((element) => {
    const id = Number(element.dataset.profile);
    element.setAttribute('aria-pressed', String(id === state.profile));
    if (id > 0 && state.profiles?.[id - 1] === false) {
      element.disabled = true;
      element.querySelector('span').textContent = 'Not configured';
    } else {
      element.querySelector('span').textContent = id === 0 ? 'Uncalibrated' : 'Saved profile';
    }
  });
  $$('[data-toggle]').forEach((element) => {
    const name = element.dataset.toggle;
    const known = state[name] !== undefined;
    if (element.getAttribute('role') === 'switch') {
      element.setAttribute('aria-checked', String(state[name] === 1));
      element.dataset.unknown = String(!known);
    } else element.setAttribute('aria-pressed', String(state[name] === 1));
    // A toggle needs reported state to avoid guessing which action the user intended.
    element.disabled = !enabled || !known;
  });
  $('#mute span').textContent = state.mute === 1 ? 'Unmute' : 'Mute';
  const activeSource = SOURCES.find((source) => source.id === state.source);
  $('#source-summary').textContent = activeSource
    ? activeSource.name + ' selected'
    : connected
      ? 'Waiting for device state'
      : 'Awaiting connection';
  $('#eq-value').textContent = MODES.find((mode) => mode.id === state.eq)?.name ?? '--';
  $('#power-text').textContent =
    ['Standby', 'Powered on', 'Starting...', 'Going to standby...'][state.power] ?? 'Power unknown';
  $('#power').disabled = !enabled || state.power === 2 || state.power === 3;
  $('#play-pause').setAttribute('aria-label', state.playing === 1 ? 'Pause' : 'Play');
  $('#play-pause svg use').setAttribute('href', state.playing === 1 ? '#i-pause' : '#i-play');
  for (const name of ['previous', 'next', 'playPause'])
    $('[data-control="' + name + '"]').disabled = !enabled || ![4, 5].includes(state.source);
  $('#firmware').textContent = state.version ?? '--';
  $('#last-report').textContent = remote.lastReport
    ? new Date(remote.lastReport).toLocaleTimeString()
    : 'No report yet';
  $('#log').textContent = remote.logs.length
    ? remote.logs
        .slice(-60)
        .map((entry) => entry.time.slice(11, 19) + ' ' + entry.direction.toUpperCase() + '  ' + entry.message)
        .join('\n')
    : 'No activity yet.';
}
function bindRemote(instance) {
  instance.addEventListener('status', () => {
    if (remote !== instance) return;
    if (remote.status === 'disconnected') {
      clearTimeout(noticeTimer);
      pending = null;
      message('Disconnected. Connect again to control your soundbar.');
    }
    render();
  });
  instance.addEventListener('state', () => {
    if (remote !== instance) return;
    if (!preview && pending && instance.state[pending.key] === pending.value) {
      clearTimeout(noticeTimer);
      message(pending.label + ' confirmed by the soundbar.');
      pending = null;
    }
    render();
  });
  instance.addEventListener('log', () => {
    if (remote === instance) render();
  });
}
bindRemote(hardware);
async function act(operation, { key, value, label = 'Command' } = {}) {
  if (busy || remote.status !== 'connected') return;
  clearTimeout(noticeTimer);
  busy = true;
  pending = key ? { key, value, label } : null;
  message(preview ? 'Updating preview...' : 'Sending ' + label.toLowerCase() + '...');
  render();
  try {
    await operation();
    if (preview) previewMessage();
    else if (pending || !key) {
      message(label + ' sent. Waiting for the soundbar to report its state.');
      noticeTimer = setTimeout(() => {
        if (remote.status === 'connected' && (pending || !key)) {
          message(
            'No confirmation for ' +
              label.toLowerCase() +
              ' yet. Check the soundbar, refresh its state, or export the connection log.',
          );
          pending = null;
        }
      }, 4500);
    }
  } catch (error) {
    pending = null;
    message(error.message, 'error');
  } finally {
    busy = false;
    render();
  }
}
async function change(key, value, label) {
  await act(() => remote.setting(key, value), { key, value, label });
}
$('#connect').addEventListener('click', async () => {
  if (preview) {
    remote.disconnect();
    remote = hardware;
    preview = false;
    render();
  } else if (hardware.status === 'connected') {
    hardware.disconnect();
    return;
  }
  busy = true;
  render();
  message('Choose the tcl_...S55H... control device in the Bluetooth picker.');
  try {
    await hardware.connect({ showAll: $('#show-all').checked });
    if (!hardware.lastReport) {
      message(
        'Bluetooth connected. Waiting for device reports. If no values appear, refresh or export the connection log.',
      );
    } else message('Connected. Controls reflect the last report from your soundbar.');
  } catch (error) {
    message(
      error.name === 'NotFoundError'
        ? 'No device selected. Click Connect soundbar when you are ready.'
        : error.message,
      error.name === 'NotFoundError' ? '' : 'error',
    );
  } finally {
    busy = false;
    render();
  }
});
$('#help-toggle').addEventListener('click', () => {
  const expanded = $('#help-toggle').getAttribute('aria-expanded') !== 'true';
  $('#help-toggle').setAttribute('aria-expanded', String(expanded));
  $('#help-panel').hidden = !expanded;
});
$('#demo').addEventListener('click', () => {
  clearTimeout(noticeTimer);
  pending = null;
  if (preview) {
    remote.disconnect();
    remote = hardware;
    preview = false;
    message('Ready when you are. Connect your soundbar to begin.');
  } else {
    remote = new PreviewSoundbar();
    bindRemote(remote);
    preview = true;
    previewMessage();
  }
  render();
});
$$('[data-source]').forEach((button) =>
  button.addEventListener('click', () =>
    change('source', Number(button.dataset.source), button.querySelector('strong').textContent),
  ),
);
$$('[data-eq]').forEach((button) =>
  button.addEventListener('click', () =>
    change('eq', Number(button.dataset.eq), button.textContent + ' mode'),
  ),
);
$$('[data-profile]').forEach((button) =>
  button.addEventListener('click', () =>
    change('profile', Number(button.dataset.profile), 'Calibration profile'),
  ),
);
$$('[data-toggle]').forEach((button) =>
  button.addEventListener('click', () =>
    change(
      button.dataset.toggle,
      remote.state[button.dataset.toggle] === 1 ? 0 : 1,
      button.dataset.toggle === 'dts' ? 'DTS' : button.dataset.toggle,
    ),
  ),
);
$$('[data-setting]').forEach((input) => {
  input.addEventListener('input', () => {
    $('#' + input.id + '-value').textContent =
      (input.id !== 'volume' && Number(input.value) > 0 ? '+' : '') + input.value;
  });
  input.addEventListener('change', () => change(input.dataset.setting, Number(input.value), input.id));
});
$$('[data-control]').forEach((button) =>
  button.addEventListener('click', () => {
    const name = button.dataset.control;
    const key = name === 'power' ? 'power' : name === 'playPause' ? 'playing' : undefined;
    const value = key && remote.state[key] !== undefined ? (remote.state[key] === 1 ? 0 : 1) : undefined;
    return act(() => remote.control(name), {
      key: value === undefined ? undefined : key,
      value,
      label: button.getAttribute('aria-label'),
    });
  }),
);
$('#refresh').addEventListener('click', () => act(() => remote.refresh(), { label: 'State request' }));
$('#pairing').addEventListener('click', () => {
  if (confirm('Start Bluetooth audio pairing? This can interrupt the current audio connection.'))
    act(() => remote.control('pairing'), { label: 'Audio pairing' });
});
$('#export').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(remote.diagnostics(), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'soundbar-connection-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
window.addEventListener('pagehide', () => hardware.disconnect());
if (!navigator.bluetooth || !globalThis.isSecureContext)
  message(
    'For Bluetooth control, open this app in Chrome or Edge at http://localhost:4173. You can preview the controls here.',
    'error',
  );
render();
