import type { Canvas } from './canvas.js';
import type { RGB } from './effects.js';
import type { Rect } from './layout.js';

function checkColor(color: number) {
  if (!Number.isInteger(color) || color < 0 || color > 0xffffff) {
    throw new RangeError('Expected a packed RGB color (0x000000 to 0xffffff)');
  }
}

/** Convert a packed shader color to a truecolor text style value. */
export function hex(color: number): RGB {
  checkColor(color);
  return `#${color.toString(16).padStart(6, '0')}`;
}

/** Interpolate two packed 0xRRGGBB colors. */
export function blend(from: number, to: number, share: number): number {
  const t = Math.max(0, Math.min(1, share));
  const r = (from >> 16) & 255;
  const g = (from >> 8) & 255;
  const b = from & 255;
  return (Math.round(r + (((to >> 16) & 255) - r) * t) << 16) |
    (Math.round(g + (((to >> 8) & 255) - g) * t) << 8) |
    Math.round(b + ((to & 255) - b) * t);
}

/** A truecolor layer with two vertical pixels per cell. Draw it before text overlays. */
export class PixelBuffer {
  readonly width: number;
  readonly height: number;
  #data: Uint32Array;
  #edges = new Map<number, { char: string; fg: number; bg: number }>();

  constructor(columns: number, rows: number) {
    if (!Number.isSafeInteger(columns) || columns < 1 || !Number.isSafeInteger(rows) || rows < 1) {
      throw new RangeError('Expected positive integer cell dimensions');
    }
    this.width = columns;
    this.height = rows * 2;
    this.#data = new Uint32Array(this.width * this.height);
  }

  clear(color = 0): this {
    checkColor(color);
    this.#data.fill(color);
    this.#edges.clear();
    return this;
  }

  /** Sample the underlying pixels, excluding sub-cell chart outlines. */
  get(x: number, y: number): number {
    if (!(x >= 0 && x < this.width && y >= 0 && y < this.height)) return 0;
    return this.#data[Math.floor(y) * this.width + Math.floor(x)];
  }

  dot(x: number, y: number, color: number, alpha = 1): this {
    if (!(x >= 0 && x < this.width && y >= 0 && y < this.height && alpha > 0)) return this;
    checkColor(color);
    const i = Math.floor(y) * this.width + Math.floor(x);
    this.#data[i] = alpha >= 1 ? color : blend(this.#data[i], color, alpha);
    return this;
  }

  fill(x: number, y: number, width: number, height: number, color: number): this {
    checkColor(color);
    const left = Math.max(0, Math.floor(x));
    const right = Math.min(this.width, Math.floor(x) + Math.floor(width));
    const bottom = Math.min(this.height, Math.floor(y) + Math.floor(height));
    if (!(left < right)) return this;
    for (let row = Math.max(0, Math.floor(y)); row < bottom; row++) {
      const start = row * this.width;
      this.#data.fill(color, start + left, start + right);
    }
    return this;
  }

  /**
   * Fill an area chart in a cell rectangle. Samples are fractions of the height,
   * from zero at the bottom to one at the top. Outlines are composited last.
   */
  area(rect: Rect, sample: (column: number) => number, color: number, opacity = 0.4, fade = 0): this {
    checkColor(color);
    if (![rect.x, rect.y, rect.columns, rect.rows].every(Number.isSafeInteger)) {
      throw new RangeError('Expected integer chart bounds');
    }
    const top = rect.y * 2;
    const bottom = top + rect.rows * 2;
    const right = Math.min(this.width, rect.x + rect.columns);
    const bright = blend(color, 0xffffff, 0.35);
    if (rect.rows <= 0 || bottom <= 0 || top >= this.height) return this;
    for (let x = Math.max(0, rect.x); x < right; x++) {
      const value = sample(x - rect.x);
      if (!Number.isFinite(value) || value <= 0) continue;
      const line = Math.min(bottom - 0.25, bottom - Math.min(1, value) * rect.rows * 2);
      const strength = fade > 0 ? Math.min(1, (x - rect.x) / fade) : 1;
      if (!strength) continue;
      const above = this.get(x, line);
      for (let y = Math.max(0, Math.floor(line)); y < Math.min(this.height, bottom); y++) {
        const under = y + 0.5 - line;
        if (under <= 0) continue;
        const depth = under / Math.max(1, bottom - line);
        const alpha = opacity * (1 - depth) ** 1.7 + 0.7 * Math.exp(-under / 1.3);
        this.dot(x, y, color, Math.min(0.96, alpha) * strength);
      }
      // Quantize the outline to one of eight lower block glyphs per cell.
      const eighths = Math.round(line * 4);
      const row = Math.floor(eighths / 8);
      if (row >= 0 && row < this.height / 2) {
        this.#edges.set(row * this.width + x, {
          char: String.fromCharCode(0x2588 - eighths % 8),
          fg: blend(above, bright, strength), bg: above,
        });
      }
    }
    return this;
  }

  /** Composite the layer at a cell offset. */
  draw(canvas: Canvas, x = 0, y = 0): void {
    canvas.shader(x, y, this.width, this.height / 2, (col, py) => this.#data[py * this.width + col]);
    for (const [index, edge] of this.#edges) {
      canvas.label(x + index % this.width, y + Math.floor(index / this.width),
        edge.char, { fg: hex(edge.fg), bg: hex(edge.bg) });
    }
  }
}
