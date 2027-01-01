// Web server: serves the page, runs the simulation clock, pushes updates over
// WebSocket and saves to disk.

import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { LOG } from '../realism.js';
import { VENDOR, loadWorld } from './assets.js';
import { mergeConfig, restoreConfig } from './config.js';
import { beatOf, snapshotOf } from './messages.js';
import { Simulator } from './simulator.js';
import { Store } from './store.js';

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? '127.0.0.1'; // this computer only
const TICK_MS = 200;
const BEAT_MS = 2000; // how often the live count is pushed

const root = fileURLToPath(new URL('..', import.meta.url));

// --- Load saved state ------------------------------------------------------

const store = new Store(process.env.DATA_DIR ?? path.join(root, 'data'), LOG.maxSessions);
const saved = store.loadState();

const simulator = new Simulator({ config: restoreConfig(saved?.config), saved, log: store.loadLog() });
if (simulator.missed) store.append(simulator.missed, simulator.log);

// --- HTTP ------------------------------------------------------------------

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '10kb' }));
// `extensions` lets /console serve console.html.
app.use(express.static(path.join(root, 'public'), { extensions: ['html'] }));
for (const [address, folder] of Object.entries(VENDOR)) app.use(`/${address}`, express.static(folder));

const world = loadWorld();
app.get('/api/world', (request, response) => response.set('Cache-Control', 'max-age=86400').json(world));

app.get('/api/config', (request, response) => response.json(simulator.config));

app.put('/api/config', (request, response) => {
  const { config, error, field } = mergeConfig(simulator.config, request.body);
  if (error) return response.status(400).json({ error, field });
  simulator.config = config;
  store.saveState(simulator.toJSON());
  broadcast({ type: 'config', config, ...beatOf(simulator) });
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

function broadcast(message) {
  const text = JSON.stringify({ simulated: true, ...message });
  for (const socket of sockets.clients) {
    if (socket.readyState === WebSocket.OPEN) socket.send(text);
  }
}

sockets.on('connection', (socket) => {
  socket.on('error', () => socket.terminate());
  socket.send(JSON.stringify(snapshotOf(simulator)));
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
  setInterval(() => broadcast({ type: 'beat', ...beatOf(simulator) }), BEAT_MS);
  setInterval(save, LOG.saveEverySec * 1000);
  console.log(`BlackGriffin running at http://${HOST === '127.0.0.1' ? 'localhost' : HOST}:${PORT}`);
});

for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP']) {
  process.on(signal, () => {
    save();
    process.exit(0);
  });
}
