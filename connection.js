// Replaces public/connection.js in the static build (see scripts/build.js).
// There is no server there, so the same simulation runs inside the page and
// its state is kept in this browser's localStorage.

import { LOG } from './realism.js';
import { mergeConfig, restoreConfig } from './sim/config.js';
import { beatOf, snapshotOf } from './sim/messages.js';
import { Simulator } from './sim/simulator.js';

const TICK_MS = 200;
const BEAT_MS = 2000;
const STATE_KEY = 'blackgriffin-state';
const LOG_KEY = 'blackgriffin-log';
const SAVED_SESSIONS = 300; // localStorage holds about 5 MB for the whole site
const CATCH_UP_MS = 5 * 60 * 1000;

export const STREAM_LABEL = 'Events as they happen';
export const WORLD_URL = 'world.json';

function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null; // blocked or damaged: start fresh
  }
}

/**
 * Pick up where this browser left off. The time since then, up to five
 * minutes, is played through first, so the page opens on a settled crowd.
 */
function startSimulator() {
  const saved = read(STATE_KEY);
  const now = Date.now();
  const savedAt = saved ? new Date(saved.savedAt).getTime() : 0;
  let clock = Math.min(now, Math.max(savedAt, now - CATCH_UP_MS));
  const simulator = new Simulator({
    config: restoreConfig(saved?.config),
    saved,
    log: read(LOG_KEY) ?? [],
    wallNow: new Date(clock),
  });
  while (clock < now) {
    const step = Math.min(1000, now - clock);
    clock += step;
    simulator.tick(step, new Date(clock));
  }
  return simulator;
}

const simulator = startSimulator();
let send = () => {};

function save() {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(simulator.toJSON()));
    localStorage.setItem(LOG_KEY, JSON.stringify(simulator.log.slice(-SAVED_SESSIONS)));
  } catch {
    // Private window or full storage. The simulation carries on unsaved.
  }
}

export function connect({ onMessage, onOpen = () => {} }) {
  send = (message) => onMessage({ simulated: true, ...message });
  onOpen();
  // Copied, because the page keeps and changes what it is given, as it would
  // with a message that came over a socket.
  send(structuredClone(snapshotOf(simulator)));

  let last = performance.now();
  setInterval(() => {
    const now = performance.now();
    const events = simulator.tick(now - last);
    last = now;
    if (events.length) send({ type: 'events', events: structuredClone(events) });
  }, TICK_MS);
  setInterval(() => send({ type: 'beat', ...beatOf(simulator) }), BEAT_MS);
  // Only the tab in view saves, so a forgotten one cannot overwrite it.
  setInterval(() => { if (!document.hidden) save(); }, LOG.saveEverySec * 1000);
  addEventListener('pagehide', save);
}

export async function saveConfig(patch) {
  const { config, error, field } = mergeConfig(simulator.config, patch);
  if (error) return { error, field };
  simulator.config = config;
  save();
  send({ type: 'config', config: structuredClone(config), ...beatOf(simulator) });
  return {};
}
