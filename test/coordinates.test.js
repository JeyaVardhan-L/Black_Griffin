import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { feature } from 'topojson-client';
import { REGIONS } from '../realism.js';
import { defaultConfig } from '../server/config.js';
import { Simulator } from '../server/simulator.js';

// Coastlines in the outline data are simplified, so a harbour city may sit
// just outside the drawn shore. Allow about 20 km.
const SHORE_TOLERANCE_DEG = 0.2;

const file = new URL('../node_modules/world-atlas/countries-50m.json', import.meta.url);
const topology = JSON.parse(readFileSync(file, 'utf8'));
const outlines = new Map(feature(topology, topology.objects.countries).features.map((f) => [f.properties.name, f.geometry]));
const ATLAS_NAMES = { 'United States': 'United States of America' };

const ringsOf = ({ type, coordinates }) => (type === 'Polygon' ? [coordinates] : coordinates).flat();

/** Even-odd rule over all rings, which also handles holes. */
function inside(rings, lng, lat) {
  let result = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [x1, y1] = ring[i];
      const [x2, y2] = ring[j];
      if (y1 > lat !== y2 > lat && lng < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1) result = !result;
    }
  }
  return result;
}

/** Distance in degrees to the nearest border segment. */
function toBorder(rings, lng, lat) {
  let nearest = Infinity;
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const [x1, y1] = ring[i - 1];
      const [dx, dy] = [ring[i][0] - x1, ring[i][1] - y1];
      const t = Math.max(0, Math.min(1, ((lng - x1) * dx + (lat - y1) * dy) / (dx * dx + dy * dy || 1)));
      nearest = Math.min(nearest, Math.hypot(lng - x1 - t * dx, lat - y1 - t * dy));
    }
  }
  return nearest;
}

const cities = Object.values(REGIONS).flatMap((region) => region.countries.flatMap((country) =>
  country.cities.map(([city, lat, lng]) => ({ country: country.name, city, lat, lng }))));

test('every city sits inside its own country', () => {
  const misplaced = [];
  for (const { country, city, lat, lng } of cities) {
    const outline = outlines.get(ATLAS_NAMES[country] ?? country);
    assert.ok(outline, `no outline for ${country}; add its atlas name to ATLAS_NAMES`);
    const rings = ringsOf(outline);
    if (!inside(rings, lng, lat) && toBorder(rings, lng, lat) > SHORE_TOLERANCE_DEG) misplaced.push(`${city}, ${country}`);
  }
  assert.deepEqual(misplaced, []);
});

test('every visitor stands on the exact coordinates of a listed city', () => {
  const listed = new Set(cities.map((c) => [c.country, c.city, c.lat, c.lng].join()));
  const simulator = new Simulator({ config: { ...defaultConfig(), target: 300, speed: 10 }, wallNow: new Date() });
  // Someone logged by an earlier version, a little off their city.
  simulator.log.push({ ip: '1.2.3.4', region: 'europe', country: 'France', city: 'Paris', lat: 48.99, lng: 2.11, old: true });
  const seen = [];
  for (let i = 0; i < 1500; i++) for (const e of simulator.tick(200)) if (e.type === 'arrive') seen.push(e.visitor);
  assert.ok(seen.length > 1000);
  for (const v of seen) assert.ok(listed.has([v.country, v.city, v.lat, v.lng].join()), `${v.city} ${v.lat},${v.lng}`);
});
