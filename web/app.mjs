import {
  ADC_MAX, DEFAULT_MAPPING, DEMO_ZERO, DURATIONS, GRIPS, LOCATIONS, PINS, ROWS, SAMPLE_MS,
  SAMPLE_SENTENCE, adjusted, demoSample, exportCsv, importCsv, mappingValid, parseFrame, summarize,
} from './study.mjs';
import { SERIES, axisMax, drawHand, drawTrace } from './plots.mjs';

const $ = (selector) => document.querySelector(selector);
const main = $('#main');
const usbDialog = $('#usb-dialog');
const iconPaths = {
  overview: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  trials: '<path d="M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6M8 15l2 2 4-4M8 8h3m4-1 3-3 2 2-3 3-3 1z"/>',
  compare: '<path d="M4 4v16h16M8 16v-4m5 4V7m5 9V9"/>',
  setup: '<path d="M5 4v16M12 4v16M19 4v16"/><path d="M3 9h4m3 6h4m3-7h4"/>',
  usb: '<path d="M8 3v4m8-4v4M6 7h12v3a6 6 0 0 1-6 6m0 0a6 6 0 0 1-6-6V7m6 9v5"/>',
  import: '<path d="M12 3v12m-4-4 4 4 4-4M4 15v5h16v-5"/>',
  export: '<path d="M12 16V4m-4 4 4-4 4 4M4 15v5h16v-5"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
};
const icon = (name, size = 17) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[name]}</svg>`;
const navItems = { overview: 'Overview', trials: 'Guided trials', compare: 'Compare grips', setup: 'Sensor setup' };
const sources = { demo: 'Simulated', arduino: 'Arduino', import: 'CSV import' };
const recordNames = Object.fromEntries(GRIPS.map(({ id, name }) => [id, name]));
const storageKey = 'griplab.study.v1';
const number = (value) => Math.round(value).toLocaleString();
const recordedStats = new WeakMap();

function statsFor(record) {
  if (!recordedStats.has(record)) recordedStats.set(record, summarize(record.samples, record.zero));
  return recordedStats.get(record);
}

function load() {
  try {
    return JSON.parse(localStorage.getItem(storageKey)) ?? {};
  } catch {
    return {};
  }
}

const stored = load();
const state = {
  page: 'overview', source: 'demo', connection: null, connecting: false,
  mapping: mappingValid(stored.mapping) ? stored.mapping : [...DEFAULT_MAPPING],
  duration: DURATIONS.includes(stored.duration) ? stored.duration : 20,
  records: Array.isArray(stored.records) ? stored.records : [],
  zero: null, baseline: null, trial: null, live: [], lastFrameAt: 0,
  compareGroup: null, selected: null, grip: 0,
};

let noticeTimeout;
function notice(message) {
  window.clearTimeout(noticeTimeout);
  $('#notice').textContent = message;
  noticeTimeout = window.setTimeout(() => { $('#notice').textContent = ''; }, 7500);
}

function persist() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ mapping: state.mapping, duration: state.duration, records: state.records }));
  } catch {
    notice('Browser storage is unavailable or full. Export the CSV before closing this tab.');
  }
}

const groupOf = (record) => record.importBatch ? 'import' : record.source;
const recordName = (record) => recordNames[record.grip] ?? 'Imported recording';
const recordSource = (record) => record.importBatch && record.source !== 'import'
  ? `${sources[record.source]} · imported` : sources[record.source];
const currentRecord = (grip) => state.records.findLast((record) =>
  !record.importBatch && record.source === state.source && record.grip === grip.id
  && record.duration === state.duration && record.mapping.join() === state.mapping.join()
  && (state.source === 'demo' || record.zero?.join() === state.zero?.join()));
const fresh = (now = performance.now()) => state.live.length > 0 && now - state.lastFrameAt < 1000;
const zeroForSource = () => state.source === 'demo' ? DEMO_ZERO : state.zero;
const seconds = (value) => `${Number(value.toFixed(2))} s`;
const deviceButtonLabel = () => state.connecting ? 'Connecting…' : state.connection ? 'Disconnect' : 'Connect Arduino';

function header(title, detail, actions = '') {
  return `<header class="page-head"><div><h1>${title}</h1><p>${detail}</p></div>${actions && `<div class="actions">${actions}</div>`}</header>`;
}

function csvActions(records = state.records) {
  return `<button class="button" data-action="import">${icon('import', 15)}Import CSV</button>
    <button class="button" data-action="export" ${records.length ? '' : 'disabled'}>${icon('export', 15)}Export CSV</button>`;
}

function renderDevice() {
  const demo = state.source === 'demo';
  $('#device').innerHTML = `<div class="device-label"><span class="dot ${state.connection ? '' : 'waiting'}"></span>${demo ? 'Demo mode' : state.connection ? 'Arduino connected' : 'Arduino disconnected'}</div>
    <p>${demo ? 'Using simulated sensor data' : 'Connect over USB to resume'}</p>
    <button class="button" data-action="device" ${state.connecting ? 'disabled' : ''}>${icon('usb', 16)}${deviceButtonLabel()}</button>`;
  if (state.connection) $('#device p').textContent = `${state.connection.path} · USB · 115200 baud`;
}

function renderShell() {
  $('#navigation').innerHTML = Object.entries(navItems).map(([route, label]) =>
    `<a class="nav-link" href="#${route}" ${state.page === route ? 'aria-current="page"' : ''}>${icon(route)}${label}</a>`).join('');
  renderDevice();
}

function mapPanel(mapping, title, detail, badge) {
  return `<section class="panel map-panel" aria-labelledby="map-title">
    <header class="panel-head"><div><h2 id="map-title">${title}</h2><p>${detail}</p></div>${badge}</header>
    <div class="map-body">
      <div class="map-stage"><canvas id="heatmap" role="img" aria-label="Palm-side hand diagram with the four configured sensor positions"></canvas><span class="map-caption">Palm view</span></div>
      <ul class="readouts" aria-label="Sensor values">${mapping.map((location, index) => `<li style="--series:${SERIES[index]}"><i aria-hidden="true"></i><span class="location">${location}</span><output data-readout="${index}" aria-label="${location} ${PINS[index]} ADC counts" aria-live="off">–</output><span class="pin">${PINS[index]}</span></li>`).join('')}</ul>
    </div>
    <div class="map-key"><span>Low</span><span class="heat-scale" aria-hidden="true"></span><span>High</span><small>0–1023 ADC</small></div>
  </section>`;
}

function tracePanel(mapping, title, detail, top, foot) {
  return `<section class="panel trace-panel" aria-labelledby="trace-title">
    <header class="panel-head"><div><h2 id="trace-title">${title}</h2><p>${detail}</p></div><span class="trace-top">${top}</span></header>
    <canvas class="trace" id="trace" role="img" aria-label="Four channel traces in ADC counts over time"></canvas>
    <div class="series-key">${mapping.map((location, index) => `<span style="--series:${SERIES[index]}"><i aria-hidden="true"></i>${PINS[index]} ${location}</span>`).join('')}</div>
    <p class="trace-foot">${foot}</p>
  </section>`;
}

function feedBadge() {
  return '<span id="live-mode" class="pill" role="status"><span class="dot waiting" aria-hidden="true"></span><span id="live-mode-label"></span></span>';
}

function updateFeedStatus() {
  const demo = state.source === 'demo';
  const live = !demo && Boolean(state.connection) && fresh();
  const last = state.live.at(-1);
  let label = 'Simulated';
  let detail = 'Simulated input · above baseline';
  if (!demo) {
    if (live) {
      label = 'Live Arduino';
      detail = state.zero ? 'Baseline-adjusted counts' : 'Raw counts · zero the glove in Sensor setup';
    } else if (!state.connection) {
      label = 'Arduino disconnected';
      detail = last ? 'Showing the last USB readings. Reconnect Arduino to resume.' : 'Reconnect Arduino to read the sensors.';
    } else if (last) {
      label = 'USB stream paused';
      detail = 'No new readings. Showing the last sample until data resumes.';
    } else {
      label = 'Waiting for data';
      detail = 'USB port open. Waiting for readings from GripLab.ino.';
    }
  }

  const readout = $('#live-raw-counts');
  const zeroButton = $('[data-action="zero"]');
  if (zeroButton) zeroButton.disabled = !live || Boolean(state.baseline || state.trial);
  const entries = [['#live-mode-label', label], ['#live-detail', detail]];
  if (readout) entries.push(['#live-raw-counts', `Raw A1–A4: ${last ? last.raw.map(number).join(' / ') : '–'} ADC`]);
  for (const [selector, value] of entries) {
    const element = $(selector);
    if (element && element.textContent !== value) element.textContent = value;
  }
  $('#live-mode')?.classList.toggle('live', live);
  $('#live-mode .dot')?.classList.toggle('waiting', !live);
}

function overview() {
  const completed = GRIPS.filter(currentRecord).length;
  const next = Math.max(0, GRIPS.findIndex((grip) => !currentRecord(grip)));
  const demo = state.source === 'demo';
  return `${header('Grip study', 'Measure how sensor load shifts across common and osteoarthritis-friendly writing grips.', csvActions())}
    <div class="live-grid">
      ${mapPanel(state.mapping, 'Pressure map', 'Relative load at each glove sensor', feedBadge())}
      ${tracePanel(state.mapping, 'Sensor readings', 'Rolling 8-second window', demo ? '20 Hz' : 'A1–A4', '<span id="live-detail"></span>')}
    </div>
    <section class="overview-trials" aria-labelledby="guided-title">
      <header class="section-head"><div><h2 id="guided-title">Guided trials</h2><p>${completed} of ${GRIPS.length} grips recorded · ${state.duration} seconds per grip</p></div><a class="button primary" href="#${completed === GRIPS.length ? 'compare' : `trials/${next + 1}`}">${completed === GRIPS.length ? 'Compare grips' : completed ? 'Continue trials' : 'Start guided trials'}${icon('arrow', 16)}</a></header>
      ${[['common', 'Common grips'], ['oa', 'Osteoarthritis grips']].map(([group, title]) => `<h3 class="strip-title">${title}</h3><div class="trial-strip" style="--n:${GRIPS.filter((grip) => (grip.group ?? 'common') === group).length}">${GRIPS.map((grip, index) => (grip.group ?? 'common') !== group ? '' : `<a href="#trials/${index + 1}"><span class="trial-index"><span>${String(index + 1).padStart(2, '0')}</span>${currentRecord(grip) ? `<span class="done" aria-label="Recorded">${icon('check', 15)}</span>` : ''}</span><strong>${grip.name}</strong><small>${grip.short}</small></a>`).join('')}</div>`).join('')}
      <p class="inline-note">Readings are sensor counts. Use the same glove, pen and writing sample for each trial.</p>
    </section>`;
}

function durationField() {
  return `<label class="field">Trial duration<select id="duration" ${state.trial || state.baseline ? 'disabled' : ''}>${DURATIONS.map((duration) => `<option value="${duration}" ${duration === state.duration ? 'selected' : ''}>${duration} seconds</option>`).join('')}</select></label>`;
}

function ratingField(record) {
  return `<label class="field">Comfort rating (optional)<select id="rating"><option value="">Choose a rating</option>${['1 · Very uncomfortable', '2 · Uncomfortable', '3 · Neutral', '4 · Comfortable', '5 · Very comfortable'].map((label, index) => `<option value="${index + 1}" ${record.rating === index + 1 ? 'selected' : ''}>${label}</option>`).join('')}</select></label>`;
}

function trialPage() {
  const grip = GRIPS[state.grip];
  const recording = state.trial;
  const saved = currentRecord(grip);
  const needsZero = state.source === 'arduino' && !state.zero;
  const contactCount = grip.contacts ?? (grip.fourFingers ? 4 : 3);
  const thumbPosition = grip.caption ?? (grip.thumbAcross ? 'Thumb crosses the index finger' : 'Thumb opposes the index finger');
  const [previewX, previewY] = grip.preview ?? [0, 0];
  return `${header('Guided trials', 'Write the same sentence with each grip, then rate how it felt.', feedBadge())}
    <div class="trial-layout">
      <section class="panel trial-workspace" aria-labelledby="current-grip">
        <div class="grip-instructions"><h2 class="grip-title" id="current-grip">${grip.name}</h2><p class="trial-instruction">${grip.instruction}</p></div>
        <figure class="grip-preview">
          <div class="grip-preview-head"><strong>Grip preview</strong><span>${contactCount} contact points</span></div>
          ${grip.preview ? `<div class="grip-photo" id="grip-preview" style="--crop-x:${previewX};--crop-y:${previewY}"><img src="/assets/pencil-grip-reference.png" width="1406" height="761" draggable="false" alt="${grip.name} grip. ${thumbPosition}. ${grip.fourFingers ? 'The ring finger supports the pencil.' : 'The middle finger supports the pencil.'}"></div>
          <figcaption><span>${thumbPosition}</span><a href="https://link.springer.com/article/10.1007/s11145-026-10876-4#appendices" target="_blank" rel="noopener noreferrer">Image source</a></figcaption>` : `<ul class="grip-cues" id="grip-preview">${grip.cues.map((cue) => `<li>${cue}</li>`).join('')}</ul><figcaption><span>${thumbPosition}</span><a href="${grip.source[1]}" target="_blank" rel="noopener noreferrer">Source: ${grip.source[0]}</a></figcaption>`}
        </figure>
        <div class="trial-controls">
        <div class="writing-sample"><p>Write this sentence repeatedly on paper</p><blockquote>${SAMPLE_SENTENCE}</blockquote></div>
        ${recording ? `<div class="timer"><span id="timer-label" role="status">Get ready</span><strong id="timer-value" aria-hidden="true">3</strong></div><progress id="progress" max="100" value="0" aria-label="Recording progress"></progress><button class="button" data-action="cancel">Cancel trial</button>` :
          `<div class="control-row">${durationField()}${needsZero ? '<a class="button primary" href="#setup">Zero the glove</a>' : `<button class="button primary" data-action="start">${saved ? 'Record again' : 'Record trial'}${icon('arrow', 16)}</button>`}</div>`}
        ${saved && !recording ? `<div class="rating"><p class="inline-note">Saved ${number(saved.samples.length)} samples. ${state.source === 'demo' ? 'The sensor data for this trial is simulated.' : 'How did this grip feel while writing?'}</p><div class="control-row">${ratingField(saved)}<a class="button" href="#${state.grip < GRIPS.length - 1 ? `trials/${state.grip + 2}` : 'compare'}">${state.grip < GRIPS.length - 1 ? 'Next grip' : 'Compare grips'}${icon('arrow', 15)}</a></div></div>` : ''}
        ${!recording && !saved && !needsZero ? '<p class="inline-note">Start writing when the countdown ends. Stop and rest your hand between trials.</p>' : ''}
        </div>
      </section>
      <section class="panel" aria-label="Trial order"><header class="panel-head"><div><h2>Trial order</h2><p>${GRIPS.filter(currentRecord).length} of ${GRIPS.length} recorded at ${state.duration} seconds</p></div></header>
        <ol class="trial-steps">${GRIPS.map((step, index) => `<li><a href="#trials/${index + 1}" ${index === state.grip ? 'aria-current="step"' : ''}><span>${String(index + 1).padStart(2, '0')}</span><span>${step.name}</span>${currentRecord(step) ? `<span class="done" aria-label="Recorded">${icon('check', 16)}</span>` : ''}</a></li>`).join('')}</ol>
      </section>
    </div>`;
}

function comparisonRows() {
  return state.records.filter((record) => groupOf(record) === state.compareGroup);
}

function comparePage() {
  const groups = [...new Set(state.records.map(groupOf))];
  if (!groups.length) return `${header('Compare grips', 'Review the pressure map, sensor readings and comfort for each recording.', csvActions([]))}
    <section class="panel empty"><h2>No recordings yet</h2><p>Record a guided trial or import a CSV to compare sensor readings here.</p><a class="button primary" href="#trials">Go to guided trials${icon('arrow', 16)}</a></section>`;
  if (!groups.includes(state.compareGroup)) state.compareGroup = groupOf(state.records.at(-1));
  const rows = comparisonRows();
  const selected = rows.find((record) => record.id === state.selected) ?? rows.at(-1);
  state.selected = selected.id;
  const results = rows.map((record) => ({ record, stats: statsFor(record) }));
  const fingerprint = (record) => JSON.stringify([record.source, record.duration, record.mapping, record.zero, record.importBatch]);
  const peers = results.filter(({ record, stats }) => fingerprint(record) === fingerprint(selected) && record.grip !== 'imported'
    && record.zero && stats.load >= 12 && !stats.clipped.some(Boolean));
  const latest = [...new Map(peers.map((row) => [row.record.grip, row])).values()];
  const lowest = latest.length > 1 ? Math.min(...latest.map(({ stats }) => stats.load)) : null;
  const winners = lowest === null ? [] : latest.filter(({ stats }) => Math.round(stats.load) === Math.round(lowest));
  const stats = results.find(({ record }) => record.id === selected.id).stats;
  const title = recordName(selected);
  const clippedPins = PINS.filter((_, index) => stats.clipped[index]);
  const raw = selected.zero === null;
  return `${header('Compare grips', 'Review sensor load and comfort across your recordings.', csvActions(rows))}
    <div class="comparison-filters"><label class="field">Recordings<select id="compare-group">${groups.map((source) => `<option value="${source}" ${state.compareGroup === source ? 'selected' : ''}>${source === 'demo' ? 'Guided demo trials' : source === 'arduino' ? 'Guided Arduino trials' : 'Imported files'}</option>`).join('')}</select></label></div>
    ${winners.length ? `<p class="result-note"><strong>Lowest measured load${winners.length > 1 ? ' (tie)' : ''}</strong> · ${winners.map(({ record }) => recordName(record)).join(' and ')} · ${number(lowest)} summed ADC across ${latest.length} comparable grips</p>` : ''}
    <div class="panel compare-table" role="region" aria-label="Grip recordings" tabindex="0"><table>
      <thead><tr><th scope="col">Grip</th><th scope="col">Duration</th><th scope="col">Mean load</th><th scope="col">Peak channel</th><th scope="col">Comfort</th></tr></thead>
      <tbody>${results.map(({ record, stats: reading }) => `<tr class="${record.id === selected.id ? 'selected' : ''}"><th scope="row"><button data-action="select" data-id="${record.id}" aria-pressed="${record.id === selected.id}">${recordName(record)}</button><small class="trial-source">${recordSource(record)}${record.zero ? '' : ' · raw'}</small></th><td>${seconds(record.duration)}</td><td>${number(reading.load)} ADC</td><td>${number(Math.max(...reading.peak))} ADC</td><td>${record.rating === null ? '–' : `${record.rating} / 5`}</td></tr>`).join('')}</tbody>
    </table></div>
    <div class="live-grid">
      ${mapPanel(selected.mapping, 'Mean pressure map', title, `<span class="pill neutral">${recordSource(selected)}</span>`)}
      ${tracePanel(selected.mapping, 'Recorded sensor readings', title, `${selected.samples.length.toLocaleString()} samples`, raw ? 'Raw ADC counts · no saved baseline' : 'Baseline-adjusted ADC counts')}
    </div>
    ${clippedPins.length ? `<p class="inline-note" role="status">${clippedPins.join(', ')} reached the sensor limit of 1023. Reduce the load or check the wiring before repeating the trial.</p>` : ''}
    ${!raw && stats.load < 12 ? '<p class="inline-note">Very little signal above baseline. Check that the sensors respond when pressed.</p>' : ''}
    <p class="inline-note">Mean load sums the four channel averages. The lowest-load result uses the same source, placement, duration and baseline. Treat the result as a short comparison and consider your comfort rating alongside it.</p>`;
}

function setupPage() {
  const locked = state.trial || state.baseline;
  return `${header('Sensor setup', 'Match each Arduino channel to its position on the glove.')}
  <div class="setup-layout">
    <section class="panel"><h2>Glove placement</h2><p>Choose the actual location of each sensor. The starting locations are examples.</p>
      <table><thead><tr><th scope="col">Input</th><th scope="col">Breadboard row</th><th scope="col">Location</th></tr></thead><tbody>
        ${PINS.map((pin, index) => `<tr><th scope="row">${pin}</th><td>${ROWS[index]}</td><td><select data-location="${index}" aria-label="${pin} glove location" ${locked ? 'disabled' : ''}>${Object.keys(LOCATIONS).map((location) => `<option ${state.mapping[index] === location ? 'selected' : ''}>${location}</option>`).join('')}</select></td></tr>`).join('')}
      </tbody></table>
    </section>
    <section class="panel"><h2>Arduino connection</h2>
      <ol><li>Upload <strong>GripLab.ino</strong> to the Uno R3 in Arduino IDE.</li><li>Close the Serial Monitor and Plotter, then choose the board’s USB serial port.</li><li>Put on the glove, relax your hand, and zero the sensors without touching the pen.</li></ol>
      <div class="row-actions"><button class="button" data-action="device" ${state.connecting ? 'disabled' : ''}>${icon('usb', 16)}${deviceButtonLabel()}</button>
      ${state.source === 'arduino' && !state.connection ? '<button class="button" data-action="demo">Use demo data</button>' : ''}
      <button class="button primary" data-action="zero" disabled>${state.baseline ? 'Zeroing…' : 'Zero sensors'}</button></div>
      <p class="baseline-status" aria-live="polite">${state.source === 'demo' ? 'Demo mode uses a simulated baseline.' : !state.connection ? 'Reconnect Arduino to zero the sensors.' : state.baseline ? 'Hold your hand still for two seconds.' : state.zero ? `Baseline saved · ${state.zero.map(number).join(' / ')} ADC` : 'Zero the sensors before recording an Arduino trial.'}</p>
      ${state.source === 'arduino' ? '<div class="sensor-diagnostics"><p id="live-raw-counts"></p><p id="live-detail"></p></div>' : ''}
    </section>
    ${mapPanel(state.mapping, 'Placement preview', 'Lay the glove flat and press one pad. Only its channel should rise.', feedBadge())}
  </div>`;
}

const views = { overview, trials: trialPage, compare: comparePage, setup: setupPage };

function render() {
  renderShell();
  main.innerHTML = views[state.page]();
  updateFeedStatus();
  paint();
  updateTimer(performance.now());
}

let pageMotion;
function route() {
  const [requested, step] = location.hash.slice(1).split('/');
  if (requested === 'main') return;
  const previousPage = state.page;
  const previousGrip = state.grip;
  const nextPage = Object.hasOwn(views, requested) ? requested : 'overview';
  if (nextPage === 'trials') {
    const wanted = Number(step) - 1;
    const next = GRIPS.findIndex((grip) => !currentRecord(grip));
    state.grip = state.trial?.index ?? (Number.isInteger(wanted) && wanted >= 0 && wanted < GRIPS.length ? wanted : Math.max(0, next));
  }
  state.page = nextPage;
  render();
  window.scrollTo(0, 0);
  main.focus({ preventScroll: true });
  pageMotion?.cancel();
  const changingGrip = previousPage === 'trials' && nextPage === 'trials' && previousGrip !== state.grip;
  if ((!changingGrip && previousPage === nextPage) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const target = changingGrip ? $('.trial-workspace') : main;
  const offset = changingGrip ? `translateX(${state.grip > previousGrip ? 13 : -13}px)` : 'translateY(8px)';
  pageMotion = target.animate([{ opacity: .45, transform: offset }, { opacity: 1, transform: 'none' }],
    { duration: 240, easing: 'cubic-bezier(.16, 1, .3, 1)' });
}

function setLive(t, raw, now, capturedAt = now) {
  state.lastFrameAt = now;
  state.live.push({ t, raw });
  while (state.live.length > 400 || state.live[0].t < t - 8500) state.live.shift();
  if (state.baseline && capturedAt >= state.baseline.start && capturedAt < state.baseline.until) {
    state.baseline.frames.push({ raw });
  }
  const trial = state.trial;
  if (trial && capturedAt >= trial.start && capturedAt < trial.end) {
    const elapsed = Math.max(trial.samples.at(-1)?.t ?? 0, Math.round(capturedAt - trial.start));
    trial.samples.push({ t: elapsed, raw });
  }
}

function paint() {
  const hand = $('#heatmap');
  if (!hand) return;
  const trace = $('#trace');
  const record = state.page === 'compare' ? state.records.find(({ id }) => id === state.selected) : null;
  if (record) {
    const result = statsFor(record);
    drawHand(hand, record.mapping, result.mean);
    const peak = Math.max(...comparisonRows().flatMap((row) => statsFor(row).peak));
    drawTrace(trace, record.samples, { start: 0, end: Math.max(1000, record.duration * 1000, record.samples.at(-1).t), limit: axisMax(peak), zero: record.zero, rolling: false });
    updateReadouts(result.mean);
    return;
  }
  const last = state.live.at(-1);
  const zero = zeroForSource();
  const readings = last ? adjusted(last.raw, zero) : null;
  drawHand(hand, state.mapping, readings);
  updateReadouts(readings);
  if (trace) {
    const end = last?.t ?? 0;
    const peak = state.live.reduce((max, { raw }) => Math.max(max, ...adjusted(raw, zero)), 0);
    drawTrace(trace, state.live, { start: end - 8000, end, limit: axisMax(Math.max(peak, 320)), zero, rolling: true });
  }
}

function updateReadouts(values) {
  document.querySelectorAll('[data-readout]').forEach((element) => {
    const text = values ? number(values[Number(element.dataset.readout)]) : '–';
    if (text !== element.textContent) element.textContent = text;
  });
}

function updateTimer(now) {
  const trial = state.trial;
  const timer = $('#timer-value');
  if (!trial || !timer) return;
  const started = now >= trial.start;
  const label = started ? 'Write now' : 'Get ready';
  if ($('#timer-label').textContent !== label) $('#timer-label').textContent = label;
  timer.textContent = `${Math.max(0, Math.ceil(((started ? trial.end : trial.start) - now) / 1000))} s`;
  $('#progress').value = started ? (now - trial.start) / (trial.end - trial.start) * 100 : 0;
}

function startTrial() {
  if (state.trial || state.baseline || state.connecting) return;
  if (state.source === 'arduino' && (!state.connection || !state.zero || !fresh())) {
    notice('Recording needs a live USB stream and a saved baseline. Check Sensor setup.');
    return;
  }
  const start = performance.now() + 3000;
  state.trial = { index: state.grip, start, end: start + state.duration * 1000, samples: [] };
  render();
  $('[data-action="cancel"]')?.focus();
}

function finishTrial() {
  const trial = state.trial;
  state.trial = null;
  const durationMs = trial.end - trial.start;
  const times = [0, ...trial.samples.map(({ t }) => t), durationMs];
  const hasGap = times.some((time, index) => index > 0 && time - times[index - 1] > 1000);
  if (trial.samples.length < durationMs / SAMPLE_MS * .65 || hasGap) {
    render();
    notice('Recording had gaps. Keep this tab active, check the sensor connection and try again.');
    return;
  }
  const grip = GRIPS[trial.index];
  const prior = currentRecord(grip);
  const record = { id: crypto.randomUUID(), grip: grip.id, source: state.source, duration: durationMs / 1000,
    zero: [...zeroForSource()], mapping: [...state.mapping], rating: null, samples: trial.samples };
  state.records = [...state.records.filter(({ id }) => id !== prior?.id), record];
  state.compareGroup = record.source;
  state.selected = record.id;
  render();
  notice(`${grip.name} saved.`);
  persist();
  $('#rating')?.focus();
}

function finishBaseline() {
  const { frames } = state.baseline;
  state.baseline = null;
  if (frames.length < 20 || !fresh()) {
    notice('Too few readings to zero the glove. Check the USB connection and try again.');
  } else {
    const stats = summarize(frames, null);
    if (stats.clipped.some(Boolean) || stats.mean.some((value) => value > 800)) {
      notice('At least one sensor is reading near its limit. Relax your hand and check the wiring before zeroing.');
    } else {
      state.zero = stats.mean.map(Math.round);
      notice('Baseline saved for this connection.');
    }
  }
  render();
}

let demoTime = 0;
for (let time = -8000; time < 0; time += SAMPLE_MS) state.live.push({ t: time, raw: demoSample(time) });
window.setInterval(() => {
  const now = performance.now();
  const trial = state.trial;
  if (state.source === 'demo') {
    demoTime += SAMPLE_MS;
    setLive(demoTime, demoSample(demoTime, GRIPS[trial?.index ?? 0].profile), now);
  }
  if (trial && now >= trial.end) finishTrial();
  else if (trial) updateTimer(now);
  if (state.baseline && now >= state.baseline.until) finishBaseline();
  updateFeedStatus();
  if (state.page !== 'compare') paint();
}, SAMPLE_MS);

function switchToDemo() {
  state.source = 'demo';
  state.zero = null;
  state.live = [];
}

async function readPort(connection, stream) {
  const { controller } = connection;
  const decoder = new TextDecoder();
  let clockOffset = Infinity;
  let lastDeviceTime = -1;
  let pending = '';
  try {
    const reader = stream.getReader();
    connection.reader = reader;
    controller.signal.addEventListener('abort', () => { reader.cancel().catch(() => {}); }, { once: true });
    while (!controller.signal.aborted) {
      const { value, done } = await reader.read();
      if (done) break;
      pending += decoder.decode(value, { stream: true });
      const lines = pending.split('\n');
      pending = lines.pop();
      if (pending.length > 256) pending = '';
      const frames = lines.map(parseFrame).filter(Boolean);
      const now = performance.now();
      if (frames.length && frames.at(-1).t >= lastDeviceTime) {
        clockOffset = Math.min(clockOffset, now - frames.at(-1).t);
      }
      for (const frame of frames) {
        if (controller.signal.aborted) break;
        if (frame.t < lastDeviceTime) {
          state.live = [];
          state.trial = null;
          state.baseline = null;
          state.zero = null;
          clockOffset = now - frames.at(-1).t;
          render();
          notice('The Arduino restarted. Zero the glove again before recording.');
        }
        lastDeviceTime = frame.t;
        setLive(frame.t, frame.raw, now, frame.t + clockOffset);
      }
    }
  } catch {
    // A USB unplug or serial read error ends this recording connection.
  } finally {
    connection.reader?.releaseLock();
    controller.abort();
    await connection.port?.close().catch(() => {});
    if (state.connection === connection) {
      const wasRecording = Boolean(state.trial);
      state.connection = null;
      state.trial = null;
      state.baseline = null;
      if (connection.manualDisconnect) switchToDemo();
      render();
      if (wasRecording) notice('Arduino disconnected. The unfinished trial was discarded.');
      else if (connection.manualDisconnect) notice('Arduino disconnected. Demo mode is active.');
    }
  }
}

let portListRequest;
let portOpenRequest;

function toggleDevice() {
  if (state.connection) {
    state.connection.manualDisconnect = true;
    state.connection.controller.abort();
    return;
  }
  if (state.trial || state.baseline || state.connecting) {
    notice('Finish or cancel the current recording before switching sources.');
    return;
  }
  if ('serial' in navigator) {
    void connectWebSerial();
    return;
  }
  if (usbDialog.open) return;
  usbDialog.showModal();
  void refreshPorts();
}

// Chrome and Edge read the Uno directly with Web Serial. Each line reaches the page
// as soon as the board sends it, without the Node server relaying it over HTTP.
async function connectWebSerial() {
  let port;
  try {
    port = await navigator.serial.requestPort();
  } catch {
    notice('No USB port selected. Plug in the Uno, click Connect Arduino and choose its port.');
    return;
  }
  state.connecting = true;
  render();
  try {
    await port.open({ baudRate: 115200 });
  } catch {
    state.connecting = false;
    render();
    notice("Could not open the port. Close Arduino IDE's Serial Monitor or Plotter and try again.");
    return;
  }
  state.connecting = false;
  startConnection({ path: 'USB', controller: new AbortController(), reader: null, port }, port.readable);
}

function startConnection(connection, stream) {
  state.connection = connection;
  state.source = 'arduino';
  state.zero = null;
  state.live = [];
  void readPort(connection, stream);
  render();
  $('[data-action="device"]')?.focus();
  notice(connection.port
    ? 'Arduino connected. The board restarts on connect, so readings begin after about 2 seconds. Then zero the glove in Sensor setup.'
    : `Arduino connected on ${connection.path}. Zero the glove in Sensor setup.`);
}

async function refreshPorts() {
  if (portListRequest || portOpenRequest) return;
  const controller = new AbortController();
  portListRequest = controller;
  const field = $('#usb-port');
  const previous = field.value;
  const status = $('#usb-status');
  const refresh = $('[data-action="refresh-ports"]');
  refresh.disabled = true;
  $('#usb-connect').disabled = true;
  field.disabled = true;
  status.textContent = 'Looking for USB serial ports…';
  try {
    const response = await fetch('/api/serial/ports', { signal: controller.signal, cache: 'no-store' });
    if (!response.ok) throw new Error((await response.json()).error);
    const { ports } = await response.json();
    if (controller.signal.aborted) return;
    field.replaceChildren();
    if (ports.length > 1) field.add(new Option('Select the Uno’s port', ''));
    for (const { path, label } of ports) field.add(new Option(`${path} · ${label}`, path));
    if (ports.some(({ path }) => path === previous)) field.value = previous;
    $('#usb-port-field').hidden = !ports.length;
    status.textContent = ports.length ? 'Choose the same port shown in Arduino IDE.'
      : 'No USB serial ports found. Connect the Arduino with a USB data cable, then refresh.';
  } catch (error) {
    if (controller.signal.aborted) return;
    field.replaceChildren();
    $('#usb-port-field').hidden = true;
    status.textContent = error instanceof SyntaxError ? 'Restart the GripLab server to load USB serial support.'
      : error.message || 'Could not list USB serial ports.';
  } finally {
    if (portListRequest === controller) {
      portListRequest = null;
      field.disabled = false;
      refresh.disabled = false;
      $('#usb-connect').disabled = !field.value;
    }
  }
}

$('#usb-port').addEventListener('change', (event) => {
  $('#usb-connect').disabled = !event.target.value;
});

$('#usb-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const field = $('#usb-port');
  const path = field.value;
  if (!path || portOpenRequest || portListRequest) return;
  const controller = new AbortController();
  portOpenRequest = controller;
  state.connecting = true;
  field.disabled = true;
  $('#usb-connect').disabled = true;
  $('[data-action="refresh-ports"]').disabled = true;
  $('#usb-status').textContent = `Opening ${path}…`;
  try {
    const query = new URLSearchParams({ path });
    const response = await fetch(`/api/serial/read?${query}`, { method: 'POST', signal: controller.signal });
    if (!response.ok) throw new Error((await response.json()).error);
    if (!response.body) throw new Error('Could not start the USB serial stream.');
    if (controller.signal.aborted) return;
    portOpenRequest = null;
    state.connecting = false;
    usbDialog.close();
    startConnection({ path, controller, reader: null }, response.body);
  } catch (error) {
    if (!controller.signal.aborted) {
      $('#usb-status').textContent = error.message || `Could not open ${path}. Reconnect the Arduino and try again.`;
    }
  } finally {
    if (portOpenRequest === controller) {
      portOpenRequest = null;
      state.connecting = false;
    }
    if (!portOpenRequest) {
      field.disabled = false;
      $('#usb-connect').disabled = !field.value;
      $('[data-action="refresh-ports"]').disabled = false;
    }
  }
});

usbDialog.addEventListener('close', () => {
  portListRequest?.abort();
  portOpenRequest?.abort();
});

function download() {
  const records = state.page === 'compare' ? comparisonRows() : state.records;
  if (!records.length) return;
  const blob = new Blob([exportCsv(records)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `griplab-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  switch (button.dataset.action) {
    case 'device': toggleDevice(); break;
    case 'demo': switchToDemo(); render(); break;
    case 'refresh-ports': void refreshPorts(); break;
    case 'close-usb': usbDialog.close(); break;
    case 'import': $('#csv-file').click(); break;
    case 'export': download(); break;
    case 'start': startTrial(); break;
    case 'cancel':
      state.trial = null;
      render();
      $('[data-action="start"]')?.focus();
      notice('Trial canceled.');
      break;
    case 'zero':
      if (!fresh()) { notice('Wait for Arduino sensor readings before zeroing.'); break; }
      const start = performance.now();
      state.baseline = { start, until: start + 2000, frames: [] };
      render();
      break;
    case 'select':
      state.selected = button.dataset.id;
      render();
      $(`[data-id="${state.selected}"]`)?.focus({ preventScroll: true });
      break;
  }
});

document.addEventListener('change', (event) => {
  const field = event.target;
  if (field.id === 'duration') {
    state.duration = Number(field.value);
    persist();
    render();
    $('#duration')?.focus();
  } else if (field.id === 'rating') {
    const record = currentRecord(GRIPS[state.grip]);
    if (!record) return;
    record.rating = Number(field.value) || null;
    persist();
  } else if (field.id === 'compare-group') {
    state.compareGroup = field.value;
    render();
    $('#compare-group')?.focus();
  } else if (field.dataset.location !== undefined) {
    const index = Number(field.dataset.location);
    const previous = state.mapping[index];
    const other = state.mapping.indexOf(field.value);
    if (other !== -1) state.mapping[other] = previous;
    state.mapping[index] = field.value;
    state.zero = null;
    persist();
    render();
    $(`[data-location="${index}"]`)?.focus();
  }
});

$('#csv-file').addEventListener('change', async (event) => {
  const [file] = event.target.files;
  event.target.value = '';
  if (!file) return;
  try {
    if (file.size > 6_000_000) throw new Error('Choose a CSV smaller than 6 MB.');
    const records = importCsv(await file.text(), state.mapping);
    const batch = crypto.randomUUID();
    for (const record of records) record.importBatch = batch;
    state.records.push(...records);
    state.compareGroup = 'import';
    state.selected = records[0].id;
    if (state.page === 'compare') render();
    else location.hash = 'compare';
    notice(`Imported ${records.length} ${records.length === 1 ? 'recording' : 'recordings'}.`);
    persist();
  } catch (error) {
    notice(error.message);
  }
});

window.addEventListener('hashchange', route);
window.addEventListener('resize', paint);
if (location.hash) route();
else render();
