// Files that come from npm packages: the Leaflet script, the fonts and the
// country outlines. Used by the server and by the static build.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { feature } from 'topojson-client';

const packageDir = (name) => path.dirname(createRequire(import.meta.url).resolve(`${name}/package.json`));

/** Address on the site -> folder on disk. */
export const VENDOR = {
  'vendor/leaflet': path.join(packageDir('leaflet'), 'dist'),
  'vendor/serif': path.join(packageDir('@fontsource-variable/cormorant-garamond'), 'files'),
  'vendor/sans': path.join(packageDir('@fontsource-variable/inter'), 'files'),
  'vendor/mono': path.join(packageDir('@fontsource/ibm-plex-mono'), 'files'),
};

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

/** Country outlines as GeoJSON, so the map needs no tile server. */
export function loadWorld() {
  const topology = JSON.parse(readFileSync(path.join(packageDir('world-atlas'), 'countries-110m.json'), 'utf8'));
  const world = feature(topology, topology.objects.countries);
  world.features = world.features.filter((country) => country.properties.name !== 'Antarctica');
  for (const country of world.features) {
    const { type, coordinates } = country.geometry;
    (type === 'Polygon' ? [coordinates] : coordinates).flat().forEach(unwrapRing);
  }
  return world;
}
