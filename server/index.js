// Web server: serves the page, runs the simulation clock, pushes updates over
// WebSocket and saves to disk.

import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { feature } from 'topojson-client';
import { WebSocket, WebSocketServer } from 'ws';
import { LOG, REGIONS } from '../realism.js';
import { LIMITS, defaultConfig, mergeConfig } from './config.js';
import { Simulator, publicVisitor } from './simulator.js';
import { Store } from './store.js';

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? '127.0.0.1'; // this computer only
const TICK_MS = 200;
const BEAT_MS = 2000; // how often the live count is pushed
const RECENT_IN_SNAPSHOT = 60;

const root = fileURLToPath(new URL('..', import.meta.url));
const packageDir = (name) => path.dirname(createRequire(import.meta.url).resolve(`${name}/package.json`));

// --- Load saved state ------------------------------------------------------

const store = new Store(process.env.DATA_DIR ?? path.join(root, 'data'), LOG.maxSessions);
const saved = store.loadState();

/** Saved settings on top of the defaults, dropping regions since removed. */
function startingConfig() {
  const defaults = defaultConfig();
  if (!saved?.config) return defaults;
  const geoWeights = Object.fromEntries(
    Object.entries(saved.config.geoWeights ?? {}).filter(([region]) => Object.hasOwn(REGIONS, region)),
  );
  const { config, error } = mergeConfig(defaults, { ...saved.config, geoWeights });
  if (error) console.warn(`Saved settings ignored: ${error}`);
  return config ?? defaults;
}

const simulator = new Simulator({ config: startingConfig(), saved, log: store.loadLog() });
if (simulator.missed) store.append(simulator.missed, simulator.log);

/**
 * Russia and Fiji cross the date line, where longitude jumps from 180 to -180
 * and would draw a line across the whole map. Carry on past 180 instead.
 */
function unwrapRing(ring) {
  for (let i = 1; i < ring.length; i++) {
    const jump = Math.round((ring[i][0] - ring[i - 1][0]) / 360) * 360;
    if (jump) ring[i] = [ring[i][0] - jump, ring[i][1]];
  }
  // A ring that began on the far side ends up left of the map: bring it back.
  if (ring.some(([lng]) => lng < -180.001)) ring.forEach((point, i) => { ring[i] = [point[0] + 360, point[1]]; });
}

// --- HTTP ------------------------------------------------------------------

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '10kb' }));
// `extensions` lets /console serve console.html.
app.use(express.static(path.join(root, 'public'), { extensions: ['html'] }));
app.use('/vendor/leaflet', express.static(path.join(packageDir('leaflet'), 'dist')));
app.use('/vendor/serif', express.static(path.join(packageDir('@fontsource-variable/cormorant-garamond'), 'files')));
app.use('/vendor/sans', express.static(path.join(packageDir('@fontsource-variable/inter'), 'files')));
app.use('/vendor/mono', express.static(path.join(packageDir('@fontsource/ibm-plex-mono'), 'files')));

// The guide and the realism file, linked from the landing page as plain text.
for (const [route, file] of [['/readme', 'README.md'], ['/realism', 'realism.js']]) {
  app.get(route, (request, response) => response.type('text/plain').sendFile(path.join(root, file), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } }));
}

// Country outlines come from an npm package, so the map needs no tile server.
const topology = JSON.parse(readFileSync(path.join(packageDir('world-atlas'), 'countries-110m.json'), 'utf8'));
const world = feature(topology, topology.objects.countries);
world.features = world.features.filter((country) => country.properties.name !== 'Antarctica');
for (const country of world.features) {
  const { type, coordinates } = country.geometry;
  (type === 'Polygon' ? [coordinates] : coordinates).flat().forEach(unwrapRing);
}
app.get('/api/world', (request, response) => response.set('Cache-Control', 'max-age=86400').json(world));

app.get('/api/config', (request, response) => response.json(simulator.config));

app.put('/api/config', (request, response) => {
  const { config, error, field } = mergeConfig(simulator.config, request.body);
  if (error) return response.status(400).json({ error, field });
  simulator.config = config;
  store.saveState(simulator.toJSON());
  broadcast({ type: 'config', config, ...beat() });
  return response.json(config);
});

/** Finished sessions, newest first. */
app.get('/api/sessions', (request, response) => {
  const limit = Math.min(Math.max(Number.parseInt(request.query.limit, 10) || 100, 1), LOG.maxSessions);
  response.json({ simulated: true, sessions: simulator.log.slice(-limit).reverse() });
});

app.use((error, request, response, next) => {
  if (response.headersSent) return next(error);
  const status = error.status ?? 500;
  if (status >= 500) console.error(error);
  return response.status(status).json({ error: status < 500 ? 'That request could not be read.' : 'Something went wrong on the server.' });
});

// --- WebSocket -------------------------------------------------------------

const server = createServer(app);
const sockets = new WebSocketServer({ server, path: '/live', maxPayload: 1024 });

const beat = () => ({
  count: simulator.active.size, // exact
  shown: simulator.shownCount, // rolling average, for display
  total: simulator.total,
  simNow: simulator.simNow,
});

function broadcast(message) {
  const text = JSON.stringify({ simulated: true, ...message });
  for (const socket of sockets.clients) {
    if (socket.readyState === WebSocket.OPEN) socket.send(text);
  }
}

sockets.on('connection', (socket) => {
  socket.on('error', () => socket.terminate());
  socket.send(JSON.stringify({
    simulated: true,
    type: 'snapshot',
    ...beat(),
    config: simulator.config,
    defaults: defaultConfig(),
    limits: LIMITS,
    regions: Object.fromEntries(Object.entries(REGIONS).map(([key, region]) => [key, region.label])),
    active: [...simulator.active.values()].map(publicVisitor),
    recent: simulator.log.slice(-RECENT_IN_SNAPSHOT),
  }));
});
// Errors such as a busy port are handled on `server` below.
sockets.on('error', () => {});

// --- Clocks ----------------------------------------------------------------

let lastTick = performance.now();
function tick() {
  const now = performance.now();
  const events = simulator.tick(now - lastTick);
  lastTick = now;
  if (events.length === 0) return;
  broadcast({ type: 'events', events });
  store.append(events.filter((event) => event.type === 'leave').map((event) => event.session), simulator.log);
}

/** A failed save (full disk, locked file) should not stop the display. */
function guarded(task) {
  return () => {
    try {
      task();
    } catch (error) {
      console.error(`Could not save: ${error.message}`);
    }
  };
}

const save = guarded(() => store.saveState(simulator.toJSON()));

server.on('error', (error) => {
  if (error.code !== 'EADDRINUSE') throw error;
  console.error(`Port ${PORT} is already in use. Set PORT to another number and start again.`);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  lastTick = performance.now();
  setInterval(guarded(tick), TICK_MS);
  setInterval(() => broadcast({ type: 'beat', ...beat() }), BEAT_MS);
  setInterval(save, LOG.saveEverySec * 1000);
  console.log(`BlackGriffin running at http://${HOST === '127.0.0.1' ? 'localhost' : HOST}:${PORT}`);
});

for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP']) {
  process.on(signal, () => {
    save();
    process.exit(0);
  });
}
