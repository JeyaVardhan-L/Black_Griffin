// Builds one simulated visitor: who they are and what they do while here.

import { randomUUID } from 'node:crypto';
import { BEHAVIOUR, PAGES, REFERRERS, REGIONS, USER_AGENTS } from '../realism.js';
import { between, intBetween, pick, pickWeighted } from './random.js';

/**
 * Hands out IP addresses and remembers the last `cooldown` of them, so an
 * address does not come round again until many others have been used.
 */
export class IpPool {
  constructor(rng, cooldown = BEHAVIOUR.ipCooldown) {
    this.rng = rng;
    this.cooldown = cooldown;
    this.recent = new Set(); // insertion-ordered, so the first entry is oldest
  }

  next(prefixes) {
    let ip;
    // A few tries is plenty: each prefix covers about 64,000 addresses.
    for (let attempt = 0; attempt < 20; attempt++) {
      ip = `${pick(this.rng, prefixes)}.${intBetween(this.rng, 0, 255)}.${intBetween(this.rng, 1, 254)}`;
      if (!this.recent.has(ip)) break;
    }
    this.remember(ip);
    return ip;
  }

  remember(ip) {
    this.recent.delete(ip);
    this.recent.add(ip);
    if (this.recent.size > this.cooldown) {
      this.recent.delete(this.recent.values().next().value);
    }
  }
}

/** Region by configured weight, then country, then city. */
function pickPlace(rng, geoWeights) {
  const regionKey = pickWeighted(rng, Object.keys(REGIONS), (key) => geoWeights[key] ?? 0);
  const country = pickWeighted(rng, REGIONS[regionKey].countries);
  const [city, lat, lng] = pickWeighted(rng, country.cities, (entry) => entry[3]);
  return {
    prefixes: country.ips,
    place: {
      region: regionKey,
      country: country.name,
      city,
      lat,
      lng,
    },
  };
}

/** The listed [lat, lng] of a city, so a logged visitor returns to the same spot. */
function coordinatesOf({ region, country, city }) {
  const entry = REGIONS[region]?.countries
    .find((candidate) => candidate.name === country)?.cities
    .find(([name]) => name === city);
  return entry && { lat: entry[1], lng: entry[2] };
}

function pickBrowser(rng) {
  const entry = pickWeighted(rng, USER_AGENTS);
  const version = pick(rng, entry.versions);
  return {
    userAgent: entry.ua.replaceAll('{v}', version),
    browser: entry.label.replace('{v}', version),
    device: entry.device,
  };
}

/**
 * Visit length in milliseconds. Raising a uniform roll to a power bunches
 * visits toward the short end. The mean has a closed form (meanDwellMs), which
 * is what lets the simulator work out the right arrival rate.
 */
export function drawDwellMs(rng, config) {
  const range = config.dwellMaxSec - config.dwellMinSec;
  return (config.dwellMinSec + range * rng() ** BEHAVIOUR.dwellSkew) * 1000;
}

export function meanDwellMs(config) {
  const range = config.dwellMaxSec - config.dwellMinSec;
  return (config.dwellMinSec + range / (BEHAVIOUR.dwellSkew + 1)) * 1000;
}

/**
 * Plan the page views and scrolls of a visit up front, as a list of
 * { at, type, ... } sorted by `at` (milliseconds after arrival). The
 * simulator plays the list back as simulated time passes.
 */
function planActivity(rng, landingPath, dwellMs) {
  const wanted = 1 + Math.floor((dwellMs / 1000 / BEHAVIOUR.secondsPerPage) * between(rng, 0.4, 1.4));
  const pageCount = Math.min(wanted, BEHAVIOUR.maxPages);

  // Random cut points split the visit into one stretch of time per page.
  const cuts = Array.from({ length: pageCount - 1 }, () => between(rng, 0.1, 0.95) * dwellMs).sort((a, b) => a - b);
  const starts = [0, ...cuts];
  const plan = [];
  let path = landingPath;

  starts.forEach((start, index) => {
    const end = starts[index + 1] ?? dwellMs;
    if (index > 0) {
      const others = PAGES.filter((page) => page.path !== path);
      path = pickWeighted(rng, others, (page) => page.next).path;
      plan.push({ at: start, type: 'page', path });
    }
    // Scrolls happen inside the page's stretch and only move down it.
    const scrolls = intBetween(rng, ...BEHAVIOUR.scrollsPerPage);
    const times = Array.from({ length: scrolls }, () => between(rng, start, end)).sort((a, b) => a - b);
    let depth = 0;
    for (const at of times) {
      depth = Math.min(100, Math.round(depth + between(rng, 8, 40)));
      plan.push({ at, type: 'scroll', depth });
    }
  });
  return plan;
}

/**
 * @param {object} options
 * @param {object} [options.returning] a finished session to bring back
 * @param {number} options.simNow simulated clock, in milliseconds
 * @param {Date} options.wallNow real time, used for the logged timestamps
 */
export function createVisitor({ rng, config, ipPool, returning, simNow, wallNow }) {
  let identity;
  if (returning) {
    const { ip, region, country, city, lat, lng, userAgent, browser, device } = returning;
    identity = { ip, region, country, city, lat, lng, ...coordinatesOf(returning), userAgent, browser, device };
    ipPool.remember(ip);
  } else {
    const { place, prefixes } = pickPlace(rng, config.geoWeights);
    identity = { ip: ipPool.next(prefixes), ...place, ...pickBrowser(rng) };
  }

  const referrer = pickWeighted(rng, REFERRERS);
  const landing = pickWeighted(rng, PAGES, (page) => page.landing).path;
  const dwellMs = drawDwellMs(rng, config);

  return {
    simulated: true, // every record says what it is, on the wire and on disk
    id: randomUUID(),
    ...identity,
    returning: Boolean(returning),
    referrer: referrer.label,
    referrerUrl: referrer.url,
    landing,
    path: landing, // page they are on right now
    scrollDepth: 0,
    pages: [landing],
    scrolls: 0,
    startedAt: wallNow.toISOString(),
    endedAt: null,
    startSim: simNow,
    endSim: simNow + dwellMs,
    plan: planActivity(rng, landing, dwellMs),
  };
}
