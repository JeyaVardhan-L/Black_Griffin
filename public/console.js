// Page logic: keeps a copy of the simulator's state from the WebSocket and
// draws the counts, map and session list from it.

import { createMap } from './map.js';
import { createSettings } from './settings.js';

const LIST_LENGTH = 40; // rows shown
const KEEP_FINISHED = 200; // finished sessions held in the page

const $ = (id) => document.getElementById(id);
const number = new Intl.NumberFormat('en');
const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

const active = new Map(); // id -> visitor
let finished = []; // newest first
let simClock = { at: 0, simNow: 0, speed: 1 };
let connected = false;

const map = createMap($('map'), $('map-message'));
const settings = createSettings();

/** The simulated time now, carried forward between beats. */
const simNow = () => simClock.simNow + (performance.now() - simClock.at) * simClock.speed;

// --- Counters --------------------------------------------------------------

/**
 * Walks a displayed number to its new value one step at a time over about one
 * beat, so a change of six reads as six people and not as a jump.
 */
function createCounter(element) {
  let shown = null;
  let timer;
  return (value) => {
    clearInterval(timer);
    const draw = () => { element.textContent = number.format(shown); };
    // First value, or a gap from a reconnect: show it straight away.
    if (shown === null || Math.abs(value - shown) > 200) {
      shown = value;
      draw();
      return;
    }
    const gap = Math.abs(value - shown);
    if (gap === 0) return;
    const steps = Math.min(gap, 40);
    const from = shown;
    let step = 0;
    timer = setInterval(() => {
      step += 1;
      shown = Math.round(from + ((value - from) * step) / steps);
      draw();
      if (step >= steps) clearInterval(timer);
    }, 1800 / steps);
  };
}
const showCount = createCounter($('count'));
const showTotal = createCounter($('total'));

function applyBeat({ shown, total, simNow: now }) {
  simClock = { ...simClock, simNow: now, at: performance.now() };
  showCount(shown);
  showTotal(total);
}

// --- Session list ----------------------------------------------------------

let filter = new URLSearchParams(location.search).get('show') === 'here' ? 'here' : 'all';
let paused = false;

function formatStay(ms) {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function cell(className, text, title) {
  const td = document.createElement('td');
  td.className = className;
  td.textContent = text;
  if (title) td.title = title;
  return td;
}

function row(session) {
  const here = !session.endedAt;
  const tr = document.createElement('tr');
  tr.className = here ? 'is-here' : 'is-gone';
  const stay = (here ? Math.min(simNow(), session.endSim) : session.endSim) - session.startSim;
  tr.append(
    cell('arrived', clock.format(new Date(session.startedAt))),
    cell('place', `${session.city}, ${session.country}`, `${session.city}, ${session.country}`),
    cell('ip', session.ip),
    cell('page', session.path, `Visited ${session.pages.join(', ')}`),
    cell('source', session.referrer, session.referrerUrl || 'No referrer'),
    cell('browser', session.browser, session.userAgent),
    cell('stay end', formatStay(stay)),
  );
  return tr;
}

function drawList() {
  if (paused) return;
  const here = [...active.values()];
  const sessions = (filter === 'here' ? here : [...here, ...finished])
    .sort((a, b) => b.startSim - a.startSim)
    .slice(0, LIST_LENGTH);
  $('rows').replaceChildren(...sessions.map(row));
  $('empty').hidden = sessions.length > 0;
  if (connected) $('empty').textContent = 'Nobody here yet. The first visitors arrive within a few seconds.';
}

function setFilter(next) {
  filter = next;
  for (const button of document.querySelectorAll('[data-filter]')) {
    button.setAttribute('aria-pressed', String(button.dataset.filter === filter));
  }
  setUrl('show', filter === 'here' ? 'here' : null);
}

function setPaused(next) {
  paused = next;
  $('pause').setAttribute('aria-pressed', String(paused));
}

for (const button of document.querySelectorAll('[data-filter]')) {
  button.addEventListener('click', () => {
    setFilter(button.dataset.filter);
    setPaused(false);
    drawList();
  });
}
$('pause').addEventListener('click', () => {
  setPaused(!paused);
  drawList();
});

// --- Simulator events ------------------------------------------------------

const handlers = {
  arrive({ visitor }) {
    active.set(visitor.id, visitor);
    map.arrive(visitor);
  },
  page({ id, path }) {
    const visitor = active.get(id);
    if (!visitor) return;
    visitor.path = path;
    visitor.pages.push(path);
    visitor.scrollDepth = 0;
    map.ping(visitor);
  },
  scroll({ id, depth }) {
    const visitor = active.get(id);
    if (visitor) visitor.scrollDepth = depth;
  },
  leave({ id, session }) {
    active.delete(id);
    finished.unshift(session);
    finished.length = Math.min(finished.length, KEEP_FINISHED);
    map.leave(id);
  },
};

const messages = {
  snapshot(message) {
    active.clear();
    for (const visitor of message.active) active.set(visitor.id, visitor);
    finished = message.recent.reverse();
    simClock.speed = message.config.speed;
    applyBeat(message);
    map.reset(active.values(), simNow());
    settings.load(message);
    drawList();
  },
  config(message) {
    simClock.speed = message.config.speed;
    applyBeat(message);
    settings.update(message.config);
  },
  beat: applyBeat,
  events({ events }) {
    for (const event of events) handlers[event.type](event);
  },
};

// Once a second is enough for the list and for the pins' fading.
setInterval(() => {
  if (!connected || document.hidden) return;
  drawList();
  map.fade(simNow());
}, 1000);

// --- Connection ------------------------------------------------------------

let retryMs = 1000;
function connect() {
  const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/live`);
  socket.addEventListener('open', () => {
    connected = true;
    retryMs = 1000;
    $('notice').hidden = true;
  });
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    messages[message.type]?.(message);
  });
  socket.addEventListener('close', () => {
    connected = false;
    $('notice').textContent = 'Lost the connection to the simulator. Trying again; if this stays, check that it is still running.';
    $('notice').hidden = false;
    setTimeout(connect, retryMs);
    retryMs = Math.min(retryMs * 2, 10000);
  });
}

// --- Page controls ---------------------------------------------------------

function setUrl(key, value) {
  const url = new URL(location.href);
  if (value === null) url.searchParams.delete(key);
  else url.searchParams.set(key, value);
  history.replaceState(null, '', url);
}

function showSettings(open) {
  $('settings').hidden = !open;
  $('layout').classList.toggle('settings-closed', !open);
  $('settings-toggle').setAttribute('aria-expanded', String(open));
}
$('settings-toggle').addEventListener('click', () => {
  const open = $('settings').hidden;
  showSettings(open);
  setUrl('settings', open ? 'open' : 'closed');
});

setFilter(filter);
// Open by default where there is room beside the map.
const asked = new URLSearchParams(location.search).get('settings');
showSettings(asked ? asked === 'open' : matchMedia('(min-width: 1101px)').matches);
connect();
