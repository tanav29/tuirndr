import { Spring } from 'tuirndr';
import { BLUE, TEAL, AMBER, RED } from './theme.ts';

export const TICK = 250;
export const HISTORY = 256;
// A week of requests, in buckets of two hours: busy by day, quiet at the weekend.
export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const BUCKETS = 12;
export const NOW = 7;
const PROJECTS = ['storefront', 'docs', 'checkout', 'dashboard', 'auth', 'search'];
const BRANCHES = ['main', 'main', 'fix-delivery-date', 'main', 'upgrade-parser', 'cache-headers'];
const MESSAGES = [
  'Pass the date to formatDelivery',
  'Cache product pages for an hour',
  'Upgrade the date parser',
  "Fix the header's focus ring",
  'Add a health check for the queue',
  'Stream the search results',
  'Remove the old pricing page',
];
export function commas(value: number) {
  return Math.round(value).toLocaleString('en-US');
}
export function two(value: number) {
  return String(value).padStart(2, '0');
}

export function stamp(tickAt: number) {
  const seconds = 52320 + Math.floor((tickAt * TICK) / 1000);
  return `${two(Math.floor(seconds / 3600) % 24)}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`;
}
export function age(since: number) {
  const seconds = Math.floor((since * TICK) / 1000);
  return seconds < 60 ? `${seconds}s ago` : `${Math.floor(seconds / 60)}m ago`;
}
export interface Metric {
  name: string;
  unit: string;
  color: number;
  /** Whether a rise is good news. */
  up: boolean;
  places: number;
  history: Float32Array;
  shown: Spring;
  /** What it reads this frame. */
  value: string;
}

function metric(name: string, unit: string, color: number, up: boolean, places: number): Metric {
  return {
    name,
    unit,
    color,
    up,
    places,
    history: new Float32Array(HISTORY),
    shown: new Spring(0),
    value: '',
  };
}

interface Deployment {
  project: string;
  branch: string;
  commit: string;
  message: string;
  /** The tick it was queued at. */
  at: number;
  /** How many ticks it builds for. */
  takes: number;
  failed: boolean;
}

/** The mean of a history's samples around one, some samples back: steadier than one sample. */
export function around(history: Float32Array, back: number) {
  let sum = 0;
  for (let index = 0; index < 12; index++) {
    sum += history[HISTORY - 1 - back - index] ?? 0;
  }
  return sum / 12;
}
const FLOW = 56;
function push(history: Float32Array, value: number) {
  history.copyWithin(0, 1);
  history[HISTORY - 1] = value;
}

/** Each dashboard owns a seeded traffic simulation and its rolling history. */
export function telemetry() {
  let seed = 11;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const requests = metric('Requests', 'req/s', BLUE, true, 0);
  const cached = metric('Cache hit rate', '%', TEAL, true, 1);
  const latency = metric('p99 latency', 'ms', AMBER, false, 0);
  const errors = metric('Error rate', '%', RED, false, 2);
  const metrics = [requests, cached, latency, errors];
  // The requests the cache answered, for the chart.
  const hits = new Float32Array(HISTORY);

  function region(name: string, base: number, period: number, ping: number) {
    return { name, base, period, ping, load: new Spring(base, 1.6) };
  }
  const regions = [
    region('iad1', 0.62, 17, 18),
    region('sfo1', 0.48, 24, 24),
    region('fra1', 0.71, 31, 31),
    region('hnd1', 0.38, 38, 42),
    region('gru1', 0.3, 45, 57),
    region('syd1', 0.24, 52, 63),
  ];

  const heat = new Float32Array(DAYS.length * BUCKETS);
  for (let day = 0; day < DAYS.length; day++) {
    for (let bucket = 0; bucket < BUCKETS; bucket++) {
      const daylight = Math.max(0, Math.sin(((bucket - 2.2) / 9.5) * Math.PI));
      const week = day === 5 ? 0.5 : day === 6 ? 0.42 : 0.82 + day * 0.035;
      heat[day * BUCKETS + bucket] = Math.min(1, (0.1 + 0.9 * daylight) * week + random() * 0.14);
    }
  }
  const deployments: Deployment[] = [];
  let ticks = 0;
  let clock = 0;
  // How far the frame is into its tick, 0 to 1: what the charts slide by.
  let phase = 0;
  let wander = 0;
  let spike = 0;

  function deploy(at: number) {
    const pick = Math.floor(random() * PROJECTS.length);
    deployments.unshift({
      project: PROJECTS[pick] ?? 'storefront',
      branch: BRANCHES[pick] ?? 'main',
      commit: Math.floor(random() * 0xfffffff)
        .toString(16)
        .padStart(7, '0'),
      message: MESSAGES[Math.floor(random() * MESSAGES.length)] ?? '',
      at,
      takes: 16 + Math.floor(random() * 22),
      failed: random() < 0.12,
    });
    deployments.length = Math.min(deployments.length, 10);
  }

  function tick() {
    ticks++;
    wander = wander * 0.93 + (random() - 0.5) * 70;
    spike = spike * 0.82 + (random() < 0.025 ? 45 : 0);
    const rate =
      1480 + 220 * Math.sin(ticks / 43) + 110 * Math.sin(ticks / 13 + 1) + 60 * Math.sin(ticks / 5.3);
    const share = 0.72 + 0.09 * Math.sin(ticks / 29) + 0.03 * Math.sin(ticks / 7);
    push(requests.history, rate + wander);
    push(hits, (rate + wander) * share);
    push(cached.history, share * 100);
    push(latency.history, 112 + 26 * Math.sin(ticks / 23) + spike + random() * 5);
    push(errors.history, 0.21 + 0.09 * Math.sin(ticks / 31) + spike / 700 + random() * 0.02);
    if (ticks % 30 === 0) {
      deploy(ticks);
    }
  }

  // What the last minute looked like, before the first frame.
  for (let index = 0; index < HISTORY + 40; index++) {
    tick();
  }
  deployments.length = 0;
  for (const before of [170, 120, 84, 52, 30, 8]) {
    deploy(ticks - before);
  }

  /** A history's value some samples back from the chart's right edge, between the two nearest. */
  function sample(history: Float32Array, back: number) {
    const at = Math.max(0, HISTORY - 2 + phase - back);
    const index = Math.floor(at);
    const from = history[index] ?? 0;
    return from + ((history[index + 1] ?? from) - from) * (at - index);
  }

  /** How much of a deployment's build is done, or -1 once it's over. */
  function progress(item: Deployment) {
    const since = ticks - item.at;
    return since < item.takes ? Math.max(0, (since - 3 + phase) / (item.takes - 3)) : -1;
  }

  for (const m of metrics) m.shown = new Spring(around(m.history, 0), 2);

  let served = 48_201_337;
  function send(at: number) {
    const chance = random();
    const failing = around(errors.history, 0) / 100;
    const color =
      chance < failing
        ? RED
        : chance < failing + 0.04
          ? AMBER
          : chance < 0.04 + around(cached.history, 0) / 100
            ? TEAL
            : BLUE;
    const speed =
      color === AMBER
        ? 0.12 + random() * 0.08
        : color === TEAL
          ? 0.55 + random() * 0.4
          : 0.3 + random() * 0.3;
    return { at, color, speed, line: Math.floor(random() * 4) };
  }
  const flow = Array.from({ length: FLOW }, () => send(random()));

  function advance(delta: number) {
    // Bound catch-up after a suspended terminal.
    delta = Math.min(delta, 1000);
    clock += delta;
    while (clock >= TICK) {
      clock -= TICK;
      tick();
    }
    phase = clock / TICK;
    for (const m of metrics) {
      const shown = m.shown.to(around(m.history, 0)).update(delta);
      m.value = m.places ? shown.toFixed(m.places) : commas(shown);
    }
    regions.forEach((place, i) => {
      const target = place.base + 0.2 * Math.sin(ticks / place.period + i);
      place.load.to(Math.max(0.05, Math.min(0.97, target))).update(delta);
    });
    served += (around(requests.history, 0) * delta) / 1000;
    for (const point of flow) {
      point.at += (point.speed * delta) / 1000;
      if (point.at >= 1) Object.assign(point, send(point.at - 1));
    }
  }
  advance(0);
  return {
    metrics,
    requests,
    latency,
    errors,
    hits,
    regions,
    heat,
    deployments,
    sample,
    progress,
    advance,
    get ticks() {
      return ticks;
    },
    get served() {
      return Math.floor(served);
    },
    get busy() {
      return flow.slice(0, Math.round((around(requests.history, 0) / 2400) * FLOW));
    },
  };
}
export type Telemetry = ReturnType<typeof telemetry>;
