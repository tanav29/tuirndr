import { Canvas, type Color, type Style } from './canvas.js';

export type RGB = `#${string}`;
export type Palette = Record<string, Style & { char?: string }>;

/** Compile ASCII art once, then blit it anywhere. Unmapped symbols are holes. */
export function art(rows: readonly string[], palette: Palette): Canvas {
  let width = 1;
  for (const row of rows) width = Math.max(width, row.length);
  const result = new Canvas(width, Math.max(1, rows.length));
  for (let y = 0; y < rows.length; y++) {
    for (let x = 0; x < rows[y].length; x++) {
      const ch = rows[y][x];
      const paint = palette[ch];
      if (paint) result.put(x, y, paint.char ?? ch, paint);
    }
  }
  return result;
}

export function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * Math.max(0, Math.min(1, t));
}

/** Interpolate two six-digit RGB colors. */
export function mix(from: RGB, to: RGB, t: number): RGB {
  if (!/^#[\da-f]{6}$/i.test(from) || !/^#[\da-f]{6}$/i.test(to)) {
    throw new RangeError('mix needs two #RRGGBB colors');
  }
  const a = Number.parseInt(from.slice(1), 16);
  const b = Number.parseInt(to.slice(1), 16);
  let color = 0;
  for (let shift = 16; shift >= 0; shift -= 8) {
    color = color * 256 + Math.round(lerp((a >> shift) & 255, (b >> shift) & 255, t));
  }
  return `#${color.toString(16).padStart(6, '0')}`;
}

/** Sample a sprite animation in milliseconds without allocating a timer. */
export function frameAt(frames: readonly Canvas[], ms: number, frameMs: number, loop = true): Canvas {
  if (!frames.length || !(frameMs > 0)) throw new RangeError('Expected frames and a positive frame duration');
  const index = Math.floor(Math.max(ms, 0) / frameMs);
  return frames[loop ? index % frames.length : Math.min(index, frames.length - 1)];
}

/** Critically damped motion. Changing the target preserves the current velocity. */
export class Spring {
  #value: number;
  #target: number;
  #velocity = 0;
  #rate: number;

  constructor(initial: number, frequencyHz = 2.5) {
    this.#rate = 2 * Math.PI * frequencyHz;
    if (!Number.isFinite(initial) || !Number.isFinite(this.#rate) || this.#rate <= 0) {
      throw new RangeError('Expected a finite initial value and positive spring frequency');
    }
    this.#value = this.#target = initial;
  }

  get value(): number { return this.#value; }
  get target(): number { return this.#target; }
  get settled(): boolean { return this.#value === this.#target && this.#velocity === 0; }

  to(target: number): this {
    if (!Number.isFinite(target)) throw new RangeError('Expected a finite spring target');
    this.#target = target;
    return this;
  }

  /** Advance by elapsed milliseconds and return the new position. */
  update(ms: number): number {
    if (!Number.isFinite(ms) || ms < 0) throw new RangeError('Expected non-negative elapsed milliseconds');
    if (ms === 0 || this.settled) return this.#value;
    // Exact solution to x'' + 2wx' + w²x = 0, with x relative to the target.
    const seconds = ms / 1000;
    const decay = Math.exp(-this.#rate * seconds);
    const offset = this.#value - this.#target;
    const drift = (this.#velocity + this.#rate * offset) * (seconds * decay);
    this.#value = this.#target + offset * decay + drift;
    this.#velocity = this.#velocity * decay - this.#rate * drift;
    if (Math.abs(this.#value - this.#target) < 1e-6 && Math.abs(this.#velocity) < 1e-6) {
      this.#value = this.#target;
      this.#velocity = 0;
    }
    return this.#value;
  }
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  age: number;
  color: Color;
}

/** A transient layer of sparks. Positions are in cells and velocities in cells per second. */
export class Particles {
  #items: Particle[] = [];

  get count(): number {
    return this.#items.length;
  }

  burst(x: number, y: number, color: Color, count = 12, speed = 12, lifeMs = 550): void {
    if (!Number.isFinite(count) || !(lifeMs > 0)) return;
    for (let i = 0; i < count; i++) {
      const a = (i + Math.random()) * Math.PI * 2 / count;
      const v = speed * (0.45 + Math.random() * 0.55);
      this.#items.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.5 - v * 0.22,
        life: lifeMs * (0.6 + Math.random() * 0.4), age: 0, color,
      });
    }
  }

  update(ms: number, gravity = 10): void {
    const dt = ms / 1000;
    let live = 0;
    for (const p of this.#items) {
      p.age += ms;
      if (p.age >= p.life) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt + gravity * dt * dt / 2;
      p.vy += gravity * dt;
      this.#items[live++] = p;
    }
    this.#items.length = live;
  }

  draw(c: Canvas): void {
    for (const p of this.#items) {
      const char = p.age < p.life / 3 ? '*' : p.age < p.life * 0.7 ? '+' : '.';
      c.put(Math.round(p.x), Math.round(p.y), char, { fg: p.color, bg: 'transparent', bold: true });
    }
  }
}
