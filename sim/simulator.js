// The simulation itself. No timers, sockets or files in here: the server calls
// tick() with how much real time has passed and gets back a list of events.
//
// How the count stays near the target
// -----------------------------------
// Visitors arrive at random (a Poisson process) and each stays for its own
// random time. Little's law says the average number present is
//
//     arrivals per second x average seconds each one stays
//
// so arriving at a rate of target / averageStay holds the count around the
// target, with the natural wobble of people coming and going. Three things
// adjust that rate:
//   1. hour of day and a slow random drift move the level being aimed for
//   2. a gentle pull corrects the count when it wanders from that level
//   3. a ceiling on the rate turns big changes into ramps
// Nobody is ever removed early to hit a number. When the target drops, arrivals
// slow down and the count drains as visits end.

import { BEHAVIOUR, HOURLY_SHAPE, LOG } from '../realism.js';
import { exponential, gaussian, pick } from './random.js';
import { IpPool, createVisitor, meanDwellMs } from './visitor.js';

const DAY_MS = 24 * 60 * 60 * 1000;
// After the computer sleeps, carry on from where we were instead of
// simulating the gap in one go.
const MAX_TICK_MS = 1000;

const dayKey = (date) => `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;

/** Multiplier for the hour of day, interpolated so it never steps. */
export function dailyFactor(date) {
  const hour = date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
  const from = HOURLY_SHAPE[Math.floor(hour)];
  const to = HOURLY_SHAPE[(Math.floor(hour) + 1) % 24];
  return 1 + BEHAVIOUR.dailySwing * (from + (to - from) * (hour % 1));
}

export class Simulator {
  constructor({ config, rng = Math.random, wallNow = new Date(), saved = null, log = [] }) {
    this.config = config;
    this.rng = rng;
    this.ipPool = new IpPool(rng);
    this.active = new Map(); // id -> visitor, oldest first
    this.log = log; // finished sessions, oldest first
    this.simNow = 0; // simulated clock in ms; runs at `speed` x real time
    this.drift = 0;
    this.untilArrival = exponential(rng);
    this.samples = []; // recent { count, ms }, for the rolling average

    for (const session of log) this.ipPool.remember(session.ip);
    if (saved) this.#restore(saved, wallNow);

    if (saved?.day === dayKey(wallNow)) {
      this.day = saved.day;
      this.total = saved.total;
    } else {
      this.day = dayKey(wallNow);
      this.total = BEHAVIOUR.seedTotalFromMidnight ? this.#visitsSinceMidnight(wallNow) : this.active.size;
    }
  }

  /** Average arrivals per simulated millisecond for a given level. */
  #baseRate(level) {
    return level / meanDwellMs(this.config);
  }

  /** What this traffic level would have produced so far today. */
  #visitsSinceMidnight(wallNow) {
    const midnight = new Date(wallNow);
    midnight.setHours(0, 0, 0, 0);
    const step = 10 * 60 * 1000;
    let visits = 0;
    for (let t = midnight.getTime(); t < wallNow.getTime(); t += step) {
      const span = Math.min(step, wallNow.getTime() - t);
      visits += this.#baseRate(this.config.target * dailyFactor(new Date(t))) * span;
    }
    return Math.round(visits);
  }

  /** The level the count is hovering around at this moment. */
  level(wallNow) {
    return Math.max(1, this.config.target * dailyFactor(wallNow) * (1 + this.drift));
  }

  /**
   * Advance the simulation.
   * @param {number} realMs real time since the last tick
   * @returns {Array<object>} arrive, page, scroll and leave events, in order
   */
  tick(realMs, wallNow = new Date()) {
    const events = [];
    const dt = Math.min(realMs, MAX_TICK_MS) * this.config.speed;
    this.simNow += dt;

    this.#rollDay(wallNow);
    this.#updateDrift(dt);
    this.#playActivity(events, wallNow);
    this.#admitArrivals(dt, events, wallNow);
    this.#sampleCount(Math.min(realMs, MAX_TICK_MS));
    return events;
  }

  /** Remember the count for the last few seconds of real time. */
  #sampleCount(ms) {
    this.samples.push({ count: this.active.size, ms });
    let span = this.samples.reduce((sum, sample) => sum + sample.ms, 0);
    while (this.samples.length > 1 && span > BEHAVIOUR.countAverageSec * 1000) span -= this.samples.shift().ms;
  }

  /**
   * The count to display: a rolling average, so one person leaving as another
   * arrives does not make the figure flicker.
   */
  get shownCount() {
    if (this.samples.length === 0) return this.active.size;
    let weighted = 0;
    let span = 0;
    for (const { count, ms } of this.samples) {
      weighted += count * ms;
      span += ms;
    }
    return span > 0 ? Math.round(weighted / span) : this.active.size;
  }

  /** At midnight the counter restarts at the people already here. */
  #rollDay(wallNow) {
    const today = dayKey(wallNow);
    if (today === this.day) return;
    this.day = today;
    this.total = this.active.size;
  }

  /** Mean-reverting random walk: wanders, but always heads back to zero. */
  #updateDrift(dt) {
    const share = Math.min(1, dt / (BEHAVIOUR.driftMinutes * 60 * 1000));
    this.drift += -this.drift * share + BEHAVIOUR.driftAmount * Math.sqrt(2 * share) * gaussian(this.rng);
    const limit = BEHAVIOUR.driftAmount * 2.5;
    this.drift = Math.max(-limit, Math.min(limit, this.drift));
  }

  /** Play back planned page views and scrolls, and end visits that are due. */
  #playActivity(events, wallNow) {
    for (const visitor of this.active.values()) {
      const elapsed = this.simNow - visitor.startSim;
      while (visitor.plan.length && visitor.plan[0].at <= elapsed) {
        const step = visitor.plan.shift();
        if (step.type === 'page') {
          visitor.path = step.path;
          visitor.pages.push(step.path);
          visitor.scrollDepth = 0;
          events.push({ type: 'page', id: visitor.id, path: step.path });
        } else {
          visitor.scrolls += 1;
          visitor.scrollDepth = step.depth;
          events.push({ type: 'scroll', id: visitor.id, depth: step.depth });
        }
      }
      if (this.simNow >= visitor.endSim) {
        const session = this.#finish(visitor, wallNow);
        events.push({ type: 'leave', id: visitor.id, session });
      }
    }
  }

  /**
   * Count down to the next arrival. The countdown is an exponential draw that
   * burns down faster when the rate is higher, so the rate can change at any
   * moment and arrivals stay properly random and spread out.
   */
  #admitArrivals(dt, events, wallNow) {
    const level = this.level(wallNow);
    const gap = (level - this.active.size) / level;
    const correction = Math.max(0, Math.min(BEHAVIOUR.maxRamp, 1 + BEHAVIOUR.pull * gap));
    this.untilArrival -= this.#baseRate(level) * correction * dt;

    while (this.untilArrival <= 0) {
      this.untilArrival += exponential(this.rng);
      const visitor = createVisitor({
        rng: this.rng,
        config: this.config,
        ipPool: this.ipPool,
        returning: this.#maybeReturning(),
        simNow: this.simNow,
        wallNow,
      });
      this.active.set(visitor.id, visitor);
      this.total += 1;
      events.push({ type: 'arrive', visitor: publicVisitor(visitor) });
    }
  }

  /** Now and then, bring back someone from the log who is not here already. */
  #maybeReturning() {
    if (this.log.length === 0 || this.rng() >= BEHAVIOUR.returningShare) return undefined;
    const past = pick(this.rng, this.log);
    // A region turned down to zero should stay empty.
    if (!this.config.geoWeights[past.region]) return undefined;
    for (const visitor of this.active.values()) if (visitor.ip === past.ip) return undefined;
    return past;
  }

  #finish(visitor, endedAt) {
    this.active.delete(visitor.id);
    const session = { ...publicVisitor(visitor), endedAt: endedAt.toISOString() };
    this.log.push(session);
    if (this.log.length > LOG.maxSessions) this.log.shift();
    return session;
  }

  /**
   * Pick up after a restart. The simulated clock moves on by the time we were
   * away, and anyone whose visit would have ended in the meantime has left.
   */
  #restore(saved, wallNow) {
    const savedAt = new Date(saved.savedAt).getTime();
    const away = Math.max(0, Math.min(DAY_MS, wallNow.getTime() - savedAt));
    this.simNow = saved.simNow + away * this.config.speed;
    this.drift = saved.drift ?? 0;
    const alreadyLogged = new Set(this.log.map((session) => session.id));
    this.missed = []; // finished while away; the server appends these to disk

    for (const visitor of saved.active) {
      if (alreadyLogged.has(visitor.id)) continue;
      this.active.set(visitor.id, visitor);
      this.ipPool.remember(visitor.ip);
      if (visitor.endSim <= this.simNow) {
        const endedAt = new Date(savedAt + Math.max(0, visitor.endSim - saved.simNow) / this.config.speed);
        this.missed.push(this.#finish(visitor, endedAt));
      }
    }
  }

  /** Everything needed to resume, as plain JSON. */
  toJSON(wallNow = new Date()) {
    return {
      simulated: true,
      savedAt: wallNow.toISOString(),
      day: this.day,
      total: this.total,
      simNow: this.simNow,
      drift: this.drift,
      config: this.config,
      active: [...this.active.values()],
    };
  }
}

/** A visitor without its unplayed plan, safe to send or log. */
export function publicVisitor({ plan, ...visitor }) {
  return { ...visitor, pages: [...visitor.pages] };
}
