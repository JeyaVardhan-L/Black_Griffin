// The messages a page receives. Shared by the Node server and the browser-only
// build, so both speak the same format.

import { REGIONS } from '../realism.js';
import { LIMITS, defaultConfig } from './config.js';
import { publicVisitor } from './simulator.js';

const RECENT_IN_SNAPSHOT = 60;

export const beatOf = (simulator) => ({
  count: simulator.active.size, // exact
  shown: simulator.shownCount, // rolling average, for display
  total: simulator.total,
  simNow: simulator.simNow,
});

/** Everything a page needs when it first connects. */
export const snapshotOf = (simulator) => ({
  simulated: true,
  type: 'snapshot',
  ...beatOf(simulator),
  config: simulator.config,
  defaults: defaultConfig(),
  limits: LIMITS,
  regions: Object.fromEntries(Object.entries(REGIONS).map(([key, region]) => [key, region.label])),
  active: [...simulator.active.values()].map(publicVisitor),
  recent: simulator.log.slice(-RECENT_IN_SNAPSHOT),
});
