import { desktopInfo } from './host.js';
import { RememberedSoundbar, connectionMessage } from './remembered.js';
import { NativeSoundbar } from './native-bluetooth.js';
import { PreviewSoundbar } from './demo.js';
import { SOURCES, MODES, SETTINGS } from './protocol.js';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const host = await desktopInfo;
const hardware = host?.bluetoothControls ? new NativeSoundbar(host) : new RememberedSoundbar();
let remote = hardware;
let preview = false;
let busy = true;
let connectionTicket = 0;
let noticeTimer = null;
let hostTimer = null;
let hostStopped = false;
let pending = null;
const sliderDrafts = new Map();
let adjustment = 'volume';
const labels = { volume: 'Volume', bass: 'Bass', treble: 'Treble' };
const effects = [
  { key: 'night', label: 'Night mode', detail: 'Evening listening' },
  { key: 'surround', label: 'Surround Enhance', detail: 'Spatial effect' },
  { key: 'dialogue', label: 'Dialogue Enhance', detail: 'Spoken audio' },
  { key: 'dts', label: 'DTS Virtual:X', detail: 'Virtual surround' },
];
const icon = (name) => '<svg aria-hidden="true"><use href="#i-' + name + '"/></svg>';

$$('[data-source-list]').forEach((list) => {
  list.innerHTML = SOURCES.map(
    (source) =>
      '<button class="source-button" data-source="' +
      source.id +
      '" aria-pressed="false" disabled>' +
      icon(source.icon).replace('<svg ', '<svg class="source-icon" ') +
      '<span class="source-copy"><strong>' +
      source.name +
      '</strong> <small class="source-detail">' +
      source.detail +
      '</small></span></button>',
  ).join('');
});
$$('[data-mode-list]').forEach((list) => {
  list.innerHTML = MODES.map(
    (mode) =>
      '<button class="mode-button" data-eq="' +
      mode.id +
      '" aria-pressed="false" disabled>' +
      icon('mode-' + mode.name.toLowerCase()) +
      '<span>' +
      mode.name +
      '</span></button>',
  ).join('');
});
$('#effects').innerHTML = effects
  .map(
    (effect) =>
      '<div class="effect-row"><span class="effect-label">' +
      icon('effect-' + effect.key) +
      '<span class="effect-copy"><strong>' +
      effect.label +
      '</strong><small id="effect-detail-' +
      effect.key +
      '">' +
      effect.detail +
      '</small></span></span><button class="switch" role="switch" aria-checked="false" aria-label="' +
      effect.label +
      '" aria-describedby="effect-detail-' +
      effect.key +
      '" data-toggle="' +
      effect.key +
      '" data-unknown="true" disabled></button></div>',
  )
  .join('');
$$('[data-profile-list]').forEach((list) => {
  list.innerHTML = [0, 1, 2, 3]
    .map(
      (id) =>
        '<button class="profile-button" data-profile="' +
        id +
        '" aria-pressed="false" disabled>' +
        icon(id === 0 ? 'profile-default' : 'profile') +
        (id === 0 ? 'Default' : 'Sonic ' + id) +
        ' <span>' +
        (id === 0 ? 'Uncalibrated' : 'Saved profile') +
        '</span></button>',
    )
    .join('');
});

function message(text, kind = '') {
  if ($('#message').textContent === text && $('#message').className === 'message ' + kind) return;
  $('#message').textContent = text;
  if (text.includes('Choose soundbar')) {
    const end = text.indexOf('Choose soundbar') + 'Choose soundbar'.length;
    const location = document.createElement('span');
    location.className = 'chooser-location';
    location.textContent = ' in device settings';
    $('#message').replaceChildren(text.slice(0, end), location, text.slice(end));
  }
  $('#message').className = 'message ' + kind;
  $('#message').dataset.welcome = String(text === 'Connect your soundbar to begin.');
  // A confirmation timeout can clear pending after setting its message.
  queueMicrotask(() => {
    if (!pending || preview)
      $$('button[aria-busy="true"], input[aria-busy="true"]').forEach((control) =>
        control.setAttribute('aria-busy', 'false'),
      );
  });
  $$('.feedback-inline, .dialog-feedback').forEach((output) => {
    output.textContent = text;
    output.dataset.kind = kind;
  });
}
function previewMessage() {
  message('Demo only. No soundbar commands are sent.', 'preview');
}
function setView(view) {
  view = view === 'remote' ? 'remote' : 'controls';
  $('#dashboard-view').hidden = view !== 'controls';
  $('#remote-view').hidden = view !== 'remote';
  document.body.dataset.view = view;
  $$('button[data-view]').forEach((button) =>
    button.setAttribute('aria-pressed', String(button.dataset.view === view)),
  );
  try {
    localStorage.setItem('soundbar-view', view);
  } catch {
    /* View changes still work without storage. */
  }
}
function render() {
  const state = remote.state;
  const connected = remote.status === 'connected';
  const connecting = ['connecting', 'identifying', 'scanning'].includes(remote.status);
  if (!connected) sliderDrafts.clear();
  const enabled = connected; // Determine availability before applying the temporary write lock.
  $('#native-options').hidden = !hardware.remembers;
  $('#web-help').hidden = hardware.remembers;
  $('#web-picker-help').hidden = hardware.remembers;
  $('#native-help').hidden = !hardware.remembers;
  if (hardware.remembers) {
    $('#remembered-device').textContent = hardware.info.rememberedName ?? 'No soundbar saved yet';
    $('#auto-reconnect').checked = hardware.info.autoReconnect !== false;
    $('#forget-device').disabled = busy || !hardware.info.rememberedName;
    $('#auto-reconnect').disabled = busy;
  }
  $('#status-text').textContent = preview
    ? 'Demo mode'
    : connected
      ? 'Connected'
      : connecting
        ? remote.status === 'scanning'
          ? 'Searching...'
          : 'Connecting...'
        : remote.status === 'reconnecting'
          ? 'Reconnecting...'
          : 'Not connected';
  $('#connection-status').className = 'status-pill ' + (preview ? 'preview' : connected ? 'connected' : '');
  $('#connect').disabled = busy || connecting || hardware.restoring || hostStopped || hardware.pickerOpen;
  $('#choose-soundbar').disabled = hostStopped || hardware.pickerOpen;
  $('#connection-options').disabled = hostStopped || hardware.pickerOpen;
  $('#select-soundbar').disabled = hostStopped || hardware.pickerOpen;
  $('#connect').classList.toggle('disconnect', connected && !preview);
  $('#connect span').textContent = preview
    ? 'Connect real soundbar'
    : connected
      ? 'Disconnect'
      : connecting || hardware.restoring
        ? 'Connecting...'
        : hardware.auto && hardware.info?.rememberedName
          ? 'Reconnect'
          : 'Connect soundbar';
  const connectLabel = $('#connect .connect-label').textContent;
  $('#connect .connect-short').textContent = connectLabel.startsWith('Connect ') ? 'Connect' : connectLabel;
  $('#connect').title = connectLabel;
  $('#demo span').textContent = preview ? 'Exit demo' : 'Try demo';
  $('#demo').hidden = !preview && remote.status !== 'disconnected';
  $('#demo').disabled = busy || (!preview && !['disconnected'].includes(remote.status));
  $('#footer-mode').textContent = preview ? 'Preview · Simulated controls' : 'Local Bluetooth control';
  document.body.classList.toggle('is-preview', preview);
  document.body.dataset.link = remote.status;
  $('.control-surface').setAttribute('aria-busy', String(busy && connected));

  $$(
    '[data-setting], [data-control], [data-source], [data-eq], [data-toggle], [data-profile], [data-cycle], [data-remote-step], [data-reset], #refresh, #pairing',
  ).forEach((element) => {
    element.disabled = !enabled;
  });
  for (const name of ['volume', 'bass', 'treble']) {
    const draft = sliderDrafts.get(name);
    const requested = connected && pending?.key === name ? pending.value : undefined;
    const value = draft ?? requested ?? state[name];
    const known = Number.isFinite(value);
    const unconfirmed = !preview && (draft !== undefined || requested !== undefined);
    const output = $('#' + name + '-value');
    output.textContent = known ? (name !== 'volume' && value > 0 ? '+' : '') + value : '--';
    output.setAttribute('aria-busy', String(unconfirmed));
    const slider = $('#' + name);
    slider.value = known ? value : 0;
    if (unconfirmed)
      slider.setAttribute(
        'aria-valuetext',
        value + (draft !== undefined ? ', adjusting' : ', waiting for soundbar'),
      );
    else slider.removeAttribute('aria-valuetext');
    slider.style.setProperty(
      '--fill',
      ((Number(slider.value) - Number(slider.min)) / (Number(slider.max) - Number(slider.min))) * 100 + '%',
    );
  }
  $$('[data-source]').forEach((element) =>
    element.setAttribute('aria-pressed', String(Number(element.dataset.source) === state.source)),
  );
  $$('[data-eq]').forEach((element) =>
    element.setAttribute('aria-pressed', String(Number(element.dataset.eq) === state.eq)),
  );
  $$('[data-profile]').forEach((element) => {
    const id = Number(element.dataset.profile);
    const caption =
      id === 0
        ? 'Uncalibrated'
        : state.profiles?.[id - 1] === false
          ? 'Not configured'
          : state.profiles?.[id - 1] === true
            ? 'Saved profile'
            : connected
              ? 'Waiting for device'
              : 'Connect to check';
    element.setAttribute('aria-pressed', String(id === state.profile));
    element.querySelector('span').textContent = caption;
    element.setAttribute('aria-label', (id === 0 ? 'Default' : 'Sonic ' + id) + ' ' + caption);
    element.title = caption;
    if (id > 0 && state.profiles?.[id - 1] === false) element.disabled = true;
  });
  $$('[data-toggle]').forEach((element) => {
    const name = element.dataset.toggle;
    const known = state[name] !== undefined;
    if (element.getAttribute('role') === 'switch') {
      element.setAttribute('aria-checked', String(state[name] === 1));
      element.dataset.unknown = String(!known);
    } else {
      element.setAttribute('aria-pressed', String(state[name] === 1));
      if (name === 'mute' && element.hasAttribute('aria-label'))
        element.setAttribute('aria-label', state.mute === 1 ? 'Unmute' : 'Mute');
    }
    element.disabled = !enabled || !known;
  });
  $$('[data-reset]').forEach((button) => {
    const value = state[button.dataset.reset];
    button.disabled = !connected || !Number.isFinite(value) || value === 0;
  });
  $('#mute span').textContent = state.mute === 1 ? 'Unmute' : 'Mute';
  const activeSource = SOURCES.find((source) => source.id === state.source);
  const activeMode = MODES.find((mode) => mode.id === state.eq);
  $$('#current-source-icon use, #remote-current-source-icon use').forEach((use) =>
    use.setAttribute('href', '#i-' + (activeSource?.icon ?? 'source')),
  );
  $('#current-mode-icon use').setAttribute(
    'href',
    '#i-mode-' + (activeMode?.name.toLowerCase() ?? 'standard'),
  );
  $('#remote-current-mode-icon use').setAttribute(
    'href',
    '#i-mode-' + (activeMode?.name.toLowerCase() ?? 'standard'),
  );
  $('#listening-source').textContent =
    activeSource?.name ?? (connected ? 'Waiting for input' : 'Not connected');
  $('#source-summary').textContent = activeSource
    ? activeSource.name + ' selected'
    : connected
      ? 'Waiting for device state'
      : 'Awaiting connection';
  $('#eq-value').textContent = activeMode?.name ?? '--';
  $$('.profile-summary').forEach((label) => {
    label.textContent =
      state.profile === undefined
        ? 'Saved calibrations'
        : state.profile === 0
          ? 'Default'
          : 'Sonic ' + state.profile;
  });
  const power =
    ['Standby', 'Powered on', 'Starting...', 'Going to standby...'][state.power] ?? 'Power unknown';
  $('#power-text').textContent = power;
  $('#power').setAttribute('aria-label', 'Toggle soundbar power. ' + power);
  $$('[data-control="power"]').forEach((element) => {
    element.disabled = !enabled || state.power === 2 || state.power === 3;
  });
  for (const name of ['previous', 'next', 'playPause']) {
    $$('[data-control="' + name + '"]').forEach((button) => {
      button.disabled = !enabled || ![4, 5].includes(state.source);
      if (name === 'playPause') {
        button.setAttribute('aria-label', state.playing === 1 ? 'Pause' : 'Play');
        button.querySelector('use').setAttribute('href', state.playing === 1 ? '#i-pause' : '#i-play');
      }
    });
  }
  $$('[data-cycle]').forEach((button) => {
    button.disabled = !enabled || state[button.dataset.cycle] === undefined;
  });
  $$('[data-adjust]').forEach((button) =>
    button.setAttribute('aria-pressed', String(button.dataset.adjust === adjustment)),
  );
  $$('[data-remote-step]').forEach((button) => {
    const direction = Number(button.dataset.remoteStep);
    const value = state[adjustment];
    const range = SETTINGS[adjustment];
    button.disabled =
      !enabled || value === undefined || (direction > 0 ? value >= range.max : value <= range.min);
    button.setAttribute('aria-label', (direction > 0 ? 'Increase ' : 'Decrease ') + adjustment);
  });
  $('#remote-source-value').textContent = activeSource?.name ?? '--';
  $('#remote-mode-value').textContent = activeMode?.name ?? '--';
  $('#remote-volume-value').textContent =
    state.volume === undefined ? '--' : state.volume + ' / 100' + (state.mute === 1 ? ' · Muted' : '');
  $('#remote-power-value').textContent = power === 'Power unknown' ? 'Unknown' : power;
  const adjustedValue = state[adjustment];
  $('#adjustment-value').textContent =
    labels[adjustment] +
    ' ' +
    (adjustedValue === undefined
      ? '--'
      : (adjustment !== 'volume' && adjustedValue > 0 ? '+' : '') + adjustedValue);
  $$(
    '[data-setting], [data-control], [data-source], [data-eq], [data-toggle], [data-profile], [data-cycle], [data-remote-step], [data-reset], #refresh, #pairing',
  ).forEach((element) => {
    const locked = connected && busy && !element.disabled;
    element.classList.toggle('write-locked', locked);
    if (locked) element.setAttribute('aria-disabled', 'true');
    else element.removeAttribute('aria-disabled');
    const requested =
      !preview &&
      pending &&
      ((element.dataset.source !== undefined &&
        pending.key === 'source' &&
        Number(element.dataset.source) === pending.value) ||
        (element.dataset.eq !== undefined &&
          pending.key === 'eq' &&
          Number(element.dataset.eq) === pending.value) ||
        (element.dataset.profile !== undefined &&
          pending.key === 'profile' &&
          Number(element.dataset.profile) === pending.value) ||
        element.dataset.setting === pending.key ||
        element.dataset.toggle === pending.key ||
        element.dataset.reset === pending.key);
    element.setAttribute(
      'aria-busy',
      String(Boolean(requested || (!preview && sliderDrafts.has(element.dataset.setting)))),
    );
  });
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
  instance.addEventListener('picker', () => {
    if (remote === instance) render();
  });
  instance.addEventListener('status', () => {
    if (remote !== instance) return;
    if (remote.status === 'disconnected') {
      clearTimeout(noticeTimer);
      pending = null;
      if (!busy) message('Disconnected. Use Choose soundbar to connect.');
    }
    if (instance.remembers && instance.status === 'connected') message('');
    render();
  });
  instance.addEventListener('state', () => {
    if (remote !== instance) return;
    if (!preview && pending && instance.state[pending.key] === pending.value) {
      clearTimeout(noticeTimer);
      message('');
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
  const ticket = connectionTicket;
  busy = true;
  pending = key ? { key, value, label } : null;
  message(preview ? 'Updating preview...' : '');
  render();
  try {
    await operation();
    if (ticket !== connectionTicket) return;
    if (preview) previewMessage();
    else if (pending) {
      noticeTimer = setTimeout(() => {
        if (remote.status === 'connected' && pending) {
          message(
            'No confirmation for ' +
              label.toLowerCase() +
              ' yet. Refresh the device state or export the connection log.',
          );
          pending = null;
          render();
        }
      }, 4500);
    }
  } catch (error) {
    if (ticket !== connectionTicket) return;
    pending = null;
    message(error.message, 'error');
  } finally {
    if (ticket === connectionTicket) {
      busy = false;
      render();
    }
  }
}
function change(key, value, label) {
  return act(() => remote.setting(key, value), { key, value, label });
}
function runControl(name, label) {
  const key = name === 'power' ? 'power' : name === 'playPause' ? 'playing' : undefined;
  const value = key && remote.state[key] !== undefined ? (remote.state[key] === 1 ? 0 : 1) : undefined;
  return act(() => remote.control(name), { key: value === undefined ? undefined : key, value, label });
}
async function connectSoundbar(forcePicker = false) {
  const ticket = ++connectionTicket;
  clearTimeout(noticeTimer);
  pending = null;
  if (preview) {
    remote.disconnect();
    remote = hardware;
    preview = false;
  } else if (hardware.status === 'connected' && !forcePicker) {
    hardware.disconnect();
    busy = false;
    render();
    return;
  }
  const usePicker = forcePicker || !hardware.remembers || !hardware.saved;
  busy = true;
  message(
    usePicker || !hardware.info?.rememberedName
      ? host?.bluetoothControls
        ? 'Select your soundbar.'
        : 'Choose the tcl_...S55H... control device in the Bluetooth picker.'
      : 'Reconnecting to your saved soundbar...',
  );
  render();
  try {
    await hardware.connect({ showAll: $('#show-all').checked, forcePicker });
    if (ticket !== connectionTicket) return;
    if (hardware.status !== 'connected') {
      message(
        hardware.status === 'reconnecting'
          ? 'Reconnecting to your saved soundbar...'
          : 'No soundbar connected. Use Choose soundbar to try again.',
      );
      return;
    }
    message('');
  } catch (error) {
    if (ticket !== connectionTicket) return;
    message(
      error.name === 'NotFoundError'
        ? 'No device selected. Use Choose soundbar when you are ready.'
        : connectionMessage(error),
      error.name === 'NotFoundError' ? '' : 'error',
    );
  } finally {
    if (ticket === connectionTicket) {
      busy = false;
      render();
    }
  }
}
// Temporary write locks preserve focus and appearance. Permanent unavailability
// still uses native disabled controls; Bluetooth command serialization is unchanged.
for (const type of ['pointerdown', 'click', 'keydown', 'input', 'change']) {
  document.addEventListener(
    type,
    (event) => {
      const control = event.target.closest?.('.write-locked');
      if (!control) return;
      if (
        type === 'keydown' &&
        ![
          'Enter',
          ' ',
          'ArrowLeft',
          'ArrowRight',
          'ArrowUp',
          'ArrowDown',
          'PageUp',
          'PageDown',
          'Home',
          'End',
        ].includes(event.key)
      )
        return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if ((type === 'input' || type === 'change') && control.dataset.setting) {
        render();
      }
    },
    { capture: true },
  );
}
$('#connect').addEventListener('click', () => connectSoundbar());
$('#choose-soundbar').addEventListener('click', () => connectSoundbar(true));
$$('button[data-view]').forEach((button) =>
  button.addEventListener('click', () => setView(button.dataset.view)),
);
$('#help-toggle').addEventListener('click', () => {
  $('#help-panel').showModal();
  $('#help-toggle').setAttribute('aria-expanded', 'true');
});
$('#help-panel').addEventListener('close', () => $('#help-toggle').setAttribute('aria-expanded', 'false'));
$('#details-toggle').addEventListener('click', () => $('#details-dialog').showModal());
$$('[data-close-dialog]').forEach((button) =>
  button.addEventListener('click', () => button.closest('dialog').close()),
);
$('#demo').addEventListener('click', () => {
  clearTimeout(noticeTimer);
  pending = null;
  if (preview) {
    remote.disconnect();
    remote = hardware;
    preview = false;
    message('Connect your soundbar to begin.');
  } else {
    remote = new PreviewSoundbar();
    bindRemote(remote);
    preview = true;
    previewMessage();
  }
  render();
});
$$('[data-reset]').forEach((button) =>
  button.addEventListener('click', () => change(button.dataset.reset, 0, labels[button.dataset.reset])),
);
$$('[data-source]').forEach((button) =>
  button.addEventListener('click', () =>
    change(
      'source',
      Number(button.dataset.source),
      SOURCES.find((source) => source.id === Number(button.dataset.source)).name,
    ),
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
    sliderDrafts.set(input.dataset.setting, Number(input.value));
    render();
  });
  input.addEventListener('change', () => {
    const value = Number(input.value);
    sliderDrafts.delete(input.dataset.setting);
    change(input.dataset.setting, value, labels[input.dataset.setting]);
  });
});
$$('[data-control]').forEach((button) =>
  button.addEventListener('click', () =>
    runControl(button.dataset.control, button.getAttribute('aria-label')),
  ),
);
$$('[data-adjust]').forEach((button) =>
  button.addEventListener('click', () => {
    adjustment = button.dataset.adjust;
    render();
  }),
);
$$('[data-remote-step]').forEach((button) =>
  button.addEventListener('click', () => {
    const direction = Number(button.dataset.remoteStep);
    if (adjustment === 'volume') return runControl(direction > 0 ? 'volumeUp' : 'volumeDown', labels.volume);
    const value = remote.state[adjustment];
    const spec = SETTINGS[adjustment];
    if (value !== undefined)
      return change(
        adjustment,
        Math.max(spec.min, Math.min(spec.max, value + direction)),
        labels[adjustment],
      );
  }),
);
$$('[data-cycle]').forEach((button) =>
  button.addEventListener('click', () => {
    const key = button.dataset.cycle;
    const choices =
      key === 'source'
        ? SOURCES.map((source) => source.id)
        : key === 'eq'
          ? MODES.map((mode) => mode.id)
          : [0, 1, 2, 3].filter((id) => id === 0 || remote.state.profiles?.[id - 1] !== false);
    const index = choices.indexOf(remote.state[key]);
    if (index < 0) return;
    return change(
      key,
      choices[(index + 1) % choices.length],
      key === 'source' ? 'Input' : key === 'eq' ? 'Sound mode' : 'Calibration profile',
    );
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
window.addEventListener('pagehide', () => {
  clearInterval(hostTimer);
  hardware.stop();
});
$('#auto-reconnect').addEventListener('change', async (event) => {
  try {
    await hardware.request('preferences', { autoReconnect: event.target.checked });
  } catch (error) {
    message(error.message, 'error');
    render();
  }
});
$('#forget-device').addEventListener('click', async () => {
  busy = true;
  render();
  try {
    await hardware.request('forget');
    message('Soundbar forgotten. Click Connect soundbar to choose again.');
  } catch (error) {
    message(error.message, 'error');
  } finally {
    busy = false;
    render();
  }
});
async function initialize() {
  const ticket = connectionTicket;
  try {
    const info = await desktopInfo;
    if (info?.browserApp) {
      let failures = 0;
      hostTimer = setInterval(async () => {
        try {
          const response = await fetch('/app-info.json', { signal: AbortSignal.timeout(2000) });
          if (!response.ok) throw new Error();
          failures = 0;
        } catch {
          if (++failures < 2) return;
          clearInterval(hostTimer);
          hostStopped = true;
          ++connectionTicket;
          busy = false;
          hardware.stop();
          if (preview) {
            remote.disconnect();
            remote = hardware;
            preview = false;
          }
          message('The Windows app has stopped. Open TCL-Soundbar-Control.exe to reconnect.', 'error');
          render();
        }
      }, 4000);
    }
  } catch {
    /* Browser-only mode can still use already loaded local files. */
  }
  if (hardware.remembers) {
    hardware.addEventListener('connection', () => {
      if (preview) return;
      if (hardware.status !== 'connected' && !busy)
        message(
          hardware.info.error ||
            (hardware.status === 'reconnecting'
              ? 'Reconnecting to your saved soundbar. Keep it powered on and nearby.'
              : hardware.info.rememberedName
                ? 'Disconnected. Use Choose soundbar to connect.'
                : 'Use Choose soundbar to connect.'),
        );
      render();
    });
    if (ticket === connectionTicket) hardware.start().catch((error) => message(error.message, 'error'));
  } else if (!navigator.bluetooth || !globalThis.isSecureContext) {
    message('Open the Windows app, or use Chrome or Edge for Bluetooth. Preview works here.', 'error');
  }
  if (ticket === connectionTicket) busy = false;
  render();
}
let initialView = 'controls';
try {
  initialView = localStorage.getItem('soundbar-view') ?? initialView;
} catch {
  /* Storage is optional. */
}
setView(initialView);
render();
initialize();
