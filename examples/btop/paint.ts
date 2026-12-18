import { hex, PixelBuffer, type Canvas, type Rect } from 'tuirndr';
import { mixColor, rampAt, tint, type Theme } from './theme.ts';

/** Draw a rounded, gradient-bordered panel and return its interior rectangle. */
export function panel(
  c: Canvas,
  rect: Rect,
  title: string,
  theme: Theme,
  time: number,
  accent = 0,
): Rect {
  const { x, y, columns: w, rows: h } = rect;
  if (w < 4 || h < 3) return { x, y, columns: 0, rows: 0 };
  c.fill(x, y, w, h, ' ', { bg: hex(theme.panel) });

  // A light glint travels along the top and bottom borders.
  const span = Math.max(1, w - 3);
  const sweep = ((time / 5200) % 1 + 1) % 1;
  const edge = (col: number, row: number, top: boolean) => {
    const px = (col - x - 1) / span;
    const base = mixColor(theme.panel, rampAt(theme, px * 0.6 + accent * 0.17 + (top ? 0 : 0.3), true), 0.62);
    const d = px - sweep;
    const wrapped = d - Math.round(d);
    const glint = Math.exp(-(wrapped * wrapped) / 0.004) * 0.55;
    c.label(col, row, '─', tint(mixColor(base, theme.ramp[(accent + 1) % 5] ?? 0xffffff, glint), false));
  };
  for (let col = x + 1; col < x + w - 1; col++) {
    edge(col, y, true);
    edge(col, y + h - 1, false);
  }
  const side = tint(mixColor(theme.panel, theme.border, 0.85));
  for (let row = y + 1; row < y + h - 1; row++) {
    c.label(x, row, '│', side);
    c.label(x + w - 1, row, '│', side);
  }
  const corner = (cx: number, cy: number, ch: string) => {
    // Cut the rounded corner out of the panel so the page background shows.
    c.fill(cx, cy, 1, 1, ' ', { bg: hex(theme.base) });
    c.label(cx, cy, ch, tint(mixColor(theme.panel, theme.ramp[accent % 5] ?? theme.ramp[0], 0.75)));
  };
  corner(x, y, '╭');
  corner(x + w - 1, y, '╮');
  corner(x, y + h - 1, '╰');
  corner(x + w - 1, y + h - 1, '╯');

  const label = truncateText(title, w - 8);
  if (label) {
    const tx = x + 3;
    c.label(tx, y, ` ● ${label} `, {
      fg: hex(mixColor(theme.text, theme.ramp[accent % 5] ?? theme.text, 0.28)),
      bg: hex(theme.panel),
      bold: true,
    });
    c.label(tx + 1, y, '●', {
      fg: hex(theme.ramp[accent % 5] ?? theme.ramp[0]),
      bg: hex(theme.panel),
      bold: true,
    });
  }
  return { x: x + 1, y: y + 1, columns: w - 2, rows: h - 2 };
}

export function truncateText(value: string, columns: number): string {
  if (!(columns > 0)) return '';
  const chars = Array.from(value);
  return chars.length <= columns ? value : chars.slice(0, columns - 1).join('') + '…';
}

/** A one-cell-tall bar with eighth-block precision and a shimmering gradient fill. */
export function gradientBar(
  c: Canvas,
  x: number,
  y: number,
  width: number,
  value: number,
  theme: Theme,
  accent: number,
  time: number,
): void {
  if (width <= 0) return;
  const track = mixColor(theme.panel, theme.border, 0.62);
  const share = Math.max(0, Math.min(1, value));
  const exact = share * width;
  let full = Math.floor(exact);
  let remainder = Math.round((exact - full) * 8);
  if (remainder === 8) {
    full++;
    remainder = 0;
  }
  for (let i = 0; i < width; i++) {
    if (i >= full + (remainder ? 1 : 0)) {
      c.label(x + i, y, '░', tint(track));
      continue;
    }
    const level = i / Math.max(1, width - 1);
    let color = rampAt(theme, accent * 0.13 + level * 0.48, true);
    const glint = Math.max(0, Math.sin(time / 210 + i * 0.45 - accent * 1.3));
    color = mixColor(color, 0xffffff, glint ** 5 * 0.3 + (i === full && remainder ? 0.15 : 0));
    if (i < full) c.label(x + i, y, '█', tint(color, true));
    else c.label(x + i, y, String.fromCharCode(0x2590 - remainder), tint(color, true));
  }
}

/** A memory-style segmented bar: each segment has a share and a color callback. */
export function segmentBar(
  c: Canvas,
  x: number,
  y: number,
  width: number,
  segments: readonly { share: number; color: (t: number) => number }[],
  theme: Theme,
): void {
  if (width <= 0) return;
  const total = segments.reduce((sum, seg) => sum + Math.max(0, seg.share), 0);
  let filled = Math.round(Math.max(0, Math.min(1, total)) * width);
  let cursor = 0;
  for (const seg of segments) {
    const cells = Math.min(filled, Math.round(Math.max(0, seg.share) * width));
    for (let j = 0; j < cells; j++) {
      const color = seg.color(cells > 1 ? j / (cells - 1) : 0.5);
      c.label(x + cursor + j, y, '█', tint(color, true));
    }
    cursor += cells;
    filled -= cells;
    if (filled <= 0) break;
  }
  const track = mixColor(theme.panel, theme.border, 0.62);
  for (let i = cursor; i < width; i++) c.label(x + i, y, '░', tint(track));
}

// Five-pixel-wide, seven-pixel-tall digits.
const GLYPHS: Record<string, readonly number[]> = {
  '0': [0b01110, 0b10001, 0b10011, 0b10101, 0b11001, 0b10001, 0b01110],
  '1': [0b00100, 0b01100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
  '2': [0b01110, 0b10001, 0b00001, 0b00010, 0b00100, 0b01000, 0b11111],
  '3': [0b11110, 0b00001, 0b00001, 0b01110, 0b00001, 0b00001, 0b11110],
  '4': [0b00010, 0b00110, 0b01010, 0b10010, 0b11111, 0b00010, 0b00010],
  '5': [0b11111, 0b10000, 0b11110, 0b00001, 0b00001, 0b10001, 0b01110],
  '6': [0b01110, 0b10000, 0b11110, 0b10001, 0b10001, 0b10001, 0b01110],
  '7': [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b01000, 0b01000],
  '8': [0b01110, 0b10001, 0b10001, 0b01110, 0b10001, 0b10001, 0b01110],
  '9': [0b01110, 0b10001, 0b10001, 0b01111, 0b00001, 0b00001, 0b01110],
  '%': [0b11001, 0b11010, 0b00010, 0b00100, 0b01000, 0b01011, 0b10011],
};

/** Draw a large pixel-digit readout. Needs four rows; returns the width used. */
export function pixelDigits(
  c: Canvas,
  x: number,
  y: number,
  rows: number,
  value: string,
  theme: Theme,
  accent: number,
  time: number,
  pulse = 0,
): number {
  const chars = Array.from(value).filter(char => GLYPHS[char]);
  const width = Math.max(1, chars.length * 6 - 1);
  const height = Math.min(rows, 4);
  const buffer = new PixelBuffer(width, height).clear(theme.panel);
  const bright = pulse * (0.5 + 0.5 * Math.sin(time / 140));
  chars.forEach((char, index) => {
    const glyph = GLYPHS[char];
    if (!glyph) return;
    for (let row = 0; row < 7 && row < height * 2; row++) {
      const bits = glyph[row] ?? 0;
      for (let col = 0; col < 5; col++) {
        if (!(bits & (16 >> col))) continue;
        const level = 0.08 + (row / 6) * 0.5 + accent * 0.12 + Math.sin(time / 900 + index) * 0.03;
        let color = rampAt(theme, level, true);
        color = mixColor(color, 0xffffff, 0.14 + bright * 0.45);
        buffer.dot(index * 6 + col, row, color);
      }
    }
  });
  buffer.draw(c, x, y);
  return width;
}

export interface AreaSeries {
  /** Returns 0..1 per chart column. */
  sample: (column: number) => number;
  /** Color at a vertical position: 0 at the chart floor, 1 at its ceiling. */
  colorAt: (level: number) => number;
  opacity?: number;
}

export interface AreaOptions {
  grid?: boolean;
  /** Extra glow points in local pixel coordinates. */
  glows?: readonly { x: number; y: number; radius: number; color: number; strength: number }[];
}

/**
 * One or more overlaid pixel area charts. Fills follow a color gradient by
 * height; outlines use eighth-cell blocks and glows blend softly on top.
 */
export function areaChart(
  c: Canvas,
  rect: Rect,
  theme: Theme,
  series: readonly AreaSeries[],
  options: AreaOptions = {},
): void {
  const { columns: w, rows: h } = rect;
  if (w < 1 || h < 1) return;
  const p = new PixelBuffer(w, h).clear(theme.panel);
  const heightPx = h * 2;
  if (options.grid !== false && h >= 2) {
    const gridColor = mixColor(theme.panel, theme.border, 0.42);
    for (const fraction of h >= 4 ? [0.25, 0.5, 0.75] : [0.5]) {
      const row = Math.round(heightPx * fraction);
      for (let col = 0; col < w; col += h >= 4 ? 1 : 2) p.dot(col, row, gridColor, 0.9);
    }
  }
  for (const line of series) {
    const opacity = line.opacity ?? 0.42;
    for (let col = 0; col < w; col++) {
      const raw = line.sample(col);
      if (!Number.isFinite(raw) || raw <= 0) continue;
      const value = Math.min(1, raw);
      const top = heightPx - value * heightPx;
      for (let py = Math.max(0, Math.floor(top)); py < heightPx; py++) {
        const level = 1 - (py + 0.5) / heightPx;
        const depth = (py + 0.5 - top) / Math.max(1, heightPx - top);
        const alpha = opacity * (0.3 + 0.7 * (1 - depth) ** 0.9) + 0.55 * Math.exp(-(py + 0.5 - top) / 1.4);
        if (alpha > 0.01) p.dot(col, py, line.colorAt(level), Math.min(0.95, alpha));
      }
    }
  }
  for (const glow of options.glows ?? []) {
    const left = Math.max(0, Math.floor(glow.x - glow.radius));
    const right = Math.min(w, Math.ceil(glow.x + glow.radius));
    for (let py = Math.max(0, Math.floor(glow.y - glow.radius)); py < Math.min(heightPx, Math.ceil(glow.y + glow.radius)); py++) {
      for (let px = left; px < right; px++) {
        const share = 1 - Math.hypot(px + 0.5 - glow.x, py + 0.5 - glow.y) / glow.radius;
        if (share > 0) p.dot(px, py, glow.color, glow.strength * share * share);
      }
    }
  }
  p.draw(c, rect.x, rect.y);
  for (const line of series) {
    for (let col = 0; col < w; col++) {
      const raw = line.sample(col);
      if (!Number.isFinite(raw) || raw <= 0) continue;
      const value = Math.min(1, raw);
      const top = heightPx - value * heightPx;
      const cellRow = Math.floor(top / 2);
      if (cellRow < 0 || cellRow >= h) continue;
      const within = top - cellRow * 2;
      const eighths = Math.max(1, Math.min(8, Math.round((2 - within) * 4)));
      const char = String.fromCharCode(0x2580 + eighths);
      const level = 1 - (cellRow * 2 + 1) / heightPx;
      const fg = mixColor(line.colorAt(level), 0xffffff, 0.42);
      const bg = p.get(col, cellRow * 2);
      c.label(rect.x + col, rect.y + cellRow, char, { fg: hex(fg), bg: hex(bg) });
    }
  }
}

/** Draw one series; kept as a convenience wrapper around areaChart. */
export function gradientArea(
  c: Canvas,
  rect: Rect,
  theme: Theme,
  sample: (column: number) => number,
  options: { colorAt: (level: number) => number; opacity?: number; grid?: boolean } & AreaOptions,
): void {
  areaChart(c, rect, theme, [{ sample, colorAt: options.colorAt, opacity: options.opacity }], options);
}

/** A thick anti-aliased ring gauge. Fills clockwise from the top. */
export function donut(
  c: Canvas,
  x: number,
  y: number,
  columns: number,
  rows: number,
  theme: Theme,
  used: number,
  cache: number,
  time: number,
): void {
  if (columns < 4 || rows < 2) return;
  const p = new PixelBuffer(columns, rows).clear(theme.panel);
  const cx = columns / 2;
  const cy = rows;
  const outer = Math.min(columns / 2, rows) - 0.35;
  const inner = Math.max(0.8, outer * 0.62);
  const usedArc = Math.max(0, Math.min(1, used));
  const cacheArc = Math.max(0, Math.min(1 - usedArc, cache));
  const track = mixColor(theme.panel, theme.border, 0.8);
  for (let py = 0; py < rows * 2; py++) {
    for (let px = 0; px < columns; px++) {
      const dx = px + 0.5 - cx;
      const dy = py + 0.5 - cy;
      const radius = Math.hypot(dx, dy);
      const edge = Math.min(radius - inner, outer - radius);
      if (edge <= -0.15) continue;
      const alpha = Math.max(0, Math.min(1, edge * 1.6 + 0.4));
      let angle = Math.atan2(dy, dx) / (Math.PI * 2) + 0.25;
      angle = ((angle % 1) + 1) % 1;
      let color = track;
      if (angle <= usedArc) {
        const along = usedArc > 0 ? angle / usedArc : 0;
        color = rampAt(theme, 0.05 + along * 0.62 + Math.sin(time / 1600) * 0.03, true);
        // Soft highlight near the leading edge of the arc.
        const tip = Math.exp(-((usedArc - angle) ** 2) / 0.0012);
        color = mixColor(color, 0xffffff, tip * 0.3);
      } else if (angle <= usedArc + cacheArc) {
        const along = cacheArc > 0 ? (angle - usedArc) / cacheArc : 0;
        color = mixColor(mixColor(theme.panel, theme.cache, 0.6), theme.cache, along);
      }
      p.dot(px, py, color, alpha);
    }
  }
  p.draw(c, x, y);
}

/** Draw a small colored key cap followed by its label. Returns the next x position. */
export function chip(
  c: Canvas,
  x: number,
  y: number,
  key: string,
  label: string,
  theme: Theme,
  accent: number,
): number {
  const keyColor = rampAt(theme, accent * 0.13 + 0.05, true);
  const keyBg = mixColor(theme.panel, keyColor, 0.22);
  const text = ` ${key} `;
  c.label(x, y, text, { fg: hex(keyColor), bg: hex(keyBg), bold: true });
  let next = x + text.length;
  if (label) {
    c.label(next + 1, y, label, tint(theme.muted));
    next += 1 + label.length;
  }
  return next + 1;
}
