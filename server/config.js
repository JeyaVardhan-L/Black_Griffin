// Validates settings coming from the panel. The same limits are sent to the
// browser, so the sliders and the server cannot disagree.

import { DEFAULTS, REGIONS } from '../realism.js';

export const LIMITS = {
  target: { min: 5, max: 300, step: 1 },
  speed: { min: 0.25, max: 10, step: 0.25 },
  dwellMinSec: { min: 1, max: 3600, step: 1 },
  dwellMaxSec: { min: 1, max: 3600, step: 1 },
  geoWeight: { min: 0, max: 100, step: 1 },
};

const NAMES = {
  target: 'Visitors at once',
  speed: 'Speed',
  dwellMinSec: 'Shortest visit',
  dwellMaxSec: 'Longest visit',
};

export const defaultConfig = () => structuredClone(DEFAULTS);

/** Returns { config } or { error, field }. Missing fields keep their value. */
export function mergeConfig(current, patch) {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
    return { error: 'Send the settings as a JSON object.' };
  }
  const config = structuredClone(current);

  for (const field of Object.keys(NAMES)) {
    if (patch[field] === undefined) continue;
    const { min, max } = LIMITS[field];
    const value = patch[field];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
      return { field, error: `${NAMES[field]} must be a number from ${min} to ${max}.` };
    }
    config[field] = value;
  }
  if (config.dwellMinSec >= config.dwellMaxSec) {
    return { field: 'dwellMaxSec', error: 'Longest visit must be longer than the shortest visit.' };
  }

  for (const [region, value] of Object.entries(patch.geoWeights ?? {})) {
    if (!Object.hasOwn(REGIONS, region)) return { field: 'geoWeights', error: `Unknown region "${region}".` };
    const { min, max } = LIMITS.geoWeight;
    if (typeof value !== 'number' || !(value >= min && value <= max)) {
      return { field: 'geoWeights', error: `${REGIONS[region].label} must be a number from ${min} to ${max}.` };
    }
    config.geoWeights[region] = value;
  }
  if (!Object.values(config.geoWeights).some((weight) => weight > 0)) {
    return { field: 'geoWeights', error: 'At least one region needs to be above zero.' };
  }
  return { config };
}

/** Saved settings on top of the defaults, dropping regions since removed. */
export function restoreConfig(savedConfig) {
  const defaults = defaultConfig();
  if (!savedConfig) return defaults;
  const geoWeights = Object.fromEntries(
    Object.entries(savedConfig.geoWeights ?? {}).filter(([region]) => Object.hasOwn(REGIONS, region)),
  );
  const { config, error } = mergeConfig(defaults, { ...savedConfig, geoWeights });
  if (error) console.warn(`Saved settings ignored: ${error}`);
  return config ?? defaults;
}
