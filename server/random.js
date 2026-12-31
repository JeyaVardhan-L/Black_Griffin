// Small sampling helpers. Every one takes `rng`, a function returning a number
// in [0, 1), so tests can pass a seeded generator.

export const between = (rng, min, max) => min + rng() * (max - min);

export const intBetween = (rng, min, max) => Math.floor(between(rng, min, max + 1));

export const pick = (rng, list) => list[Math.floor(rng() * list.length)];

/** Pick one item, with probability proportional to weightOf(item). */
export function pickWeighted(rng, list, weightOf = (item) => item.weight) {
  const total = list.reduce((sum, item) => sum + weightOf(item), 0);
  let roll = rng() * total;
  for (const item of list) {
    roll -= weightOf(item);
    if (roll < 0) return item;
  }
  return list[list.length - 1];
}

/** Exponential with mean 1: the gap between events in a Poisson process. */
export const exponential = (rng) => -Math.log(1 - rng());

/** Standard normal, by Box-Muller. */
export const gaussian = (rng) =>
  Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
