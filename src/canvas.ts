import { ascii, type Border } from './ascii.js';
import type { Rect } from './layout.js';

const palette = [
  'black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white',
  'brightBlack', 'brightRed', 'brightGreen', 'brightYellow',
  'brightBlue', 'brightMagenta', 'brightCyan', 'brightWhite',
] as const;

/** ANSI name, 'default', palette index (0–255), or six-digit #RRGGBB. */
export type Color = (typeof palette)[number] | 'default' | number | `#${string}`;
export type Background = Color | 'transparent';

/** Row-major, unpremultiplied red, green, blue and alpha bytes. */
export interface RGBAImage {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
}

/** Local pixel coordinates, time in seconds, and a packed 0xRRGGBB result. */
export type Shader = (x: number, y: number, time: number) => number;

function channel(value: number): number {
  return Math.round(255 * Math.max(0, Math.min(1, value)));
}

/** Pack three normalized color channels into a shader color. */
export function rgb(red: number, green: number, blue: number): number {
  return (channel(red) << 16) | (channel(green) << 8) | channel(blue);
}

function channels(color: number): string {
  if (!Number.isInteger(color) || color < 0 || color > 0xffffff) {
    throw new RangeError('Expected a packed RGB color (0x000000 to 0xffffff)');
  }
  return `${color >> 16};${(color >> 8) & 255};${color & 255}`;
}

export interface Style {
  fg?: Color;
  /** 'transparent' keeps each destination background. Omit to use the terminal default. */
  bg?: Background;
  bold?: boolean;
  dim?: boolean;
  underline?: boolean;
  inverse?: boolean;
}

export interface BoxStyle extends Style {
  /** A named ASCII preset or a custom set of single-cell characters. */
  border?: keyof typeof ascii.borders | Border;
  /** A single line, clipped to fit between the corners. */
  title?: string;
}

export interface BarStyle extends Style {
  /** Character for the completed part. Defaults to '#'. */
  filled?: string;
  /** Character for the remaining part. Defaults to '-'. */
  empty?: string;
}

function colorCode(color: Color, background: boolean): string {
  const base = background ? 40 : 30;
  if (typeof color === 'number') {
    if (Number.isInteger(color) && color >= 0 && color <= 255) return `${base + 8};5;${color}`;
  } else if (/^#[\da-f]{6}$/i.test(color)) {
    const rgb = Number.parseInt(color.slice(1), 16);
    return `${base + 8};2;${channels(rgb)}`;
  } else {
    const index = (palette as readonly string[]).indexOf(color);
    if (index !== -1) return String(base + index % 8 + (index >= 8 ? 60 : 0));
  }
  throw new RangeError(`Invalid terminal color: ${color}`);
}

function attributes(style: Style, reset = '0'): string {
  const codes = [reset];
  if (style.bold) codes.push('1');
  if (style.dim) codes.push('2');
  if (style.underline) codes.push('4');
  if (style.inverse) codes.push('7');
  if (style.fg !== undefined && style.fg !== 'default') codes.push(colorCode(style.fg, false));
  if (style.bg !== undefined && style.bg !== 'default' && style.bg !== 'transparent') {
    codes.push(colorCode(style.bg, true));
  }
  return `\x1b[${codes.join(';')}m`;
}

export interface Cell {
  readonly char: string;
  /** Complete ANSI style sequence for the renderer. */
  readonly sgr: string;
  /** 'transparent' until composited over a painted background. */
  readonly bg: Background;
  /** Packed foreground RGB for an upper or lower pixel block. */
  readonly pixel?: number;
}

export const blank: Cell = { char: ' ', sgr: attributes({}), bg: 'default' };

function pixelPair(top: number, lower: number): Cell {
  const sgr = `\x1b[0;38;2;${channels(top)};48;2;${channels(lower)}m`;
  return {
    char: '\u2580', pixel: top, sgr, bg: `#${lower.toString(16).padStart(6, '0')}`,
  };
}

function pixelAt(cell: Cell, top: boolean): number | undefined {
  if (cell.pixel !== undefined && (cell.char === '\u2580') === top) return cell.pixel;
  if (typeof cell.bg === 'string' && cell.bg.startsWith('#')) return Number.parseInt(cell.bg.slice(1), 16);
}

function sample(image: RGBAImage, x: number, y: number, under: Cell, top: boolean): number | undefined {
  const i = (y * image.width + x) * 4;
  const data = image.data;
  const alpha = data[i + 3];
  if (!alpha) return undefined;
  if (alpha === 255) return (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
  // Terminal palette entries are user-defined. Only explicit RGB is known.
  const bg = pixelAt(under, top) ?? 0;
  let color = 0;
  for (let j = 0; j < 3; j++) {
    const old = (bg >> (16 - j * 8)) & 255;
    color = (color << 8) | Math.round(old + (data[i + j] - old) * alpha / 255);
  }
  return color;
}

// A fresh canvas can become a sprite or layer. Keep transparency unresolved
// until the first painted background, so the same sprite can be reused.
function over(cell: Cell, under: Cell): Cell {
  if (cell.bg !== 'transparent' || under === blank) return cell;
  if (cell.pixel !== undefined) {
    const top = cell.char === '\u2580';
    const other = pixelAt(under, !top);
    if (other !== undefined) return top ? pixelPair(cell.pixel, other) : pixelPair(other, cell.pixel);
  }
  if (under.bg === 'transparent') return cell;
  const bg = under.bg;
  const sgr = bg === 'default' ? cell.sgr : cell.sgr.slice(0, -1) + ';' + colorCode(bg, true) + 'm';
  return { ...cell, sgr, bg };
}

// Restrict output to printable, single-cell ASCII and keep control bytes out.
function printable(char: string): string {
  if (char === '') return ' ';
  return char >= ' ' && char <= '~' ? char : '?';
}

export function cursorTo(x: number, y: number): string {
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y) || x < 0 || y < 0) {
    throw new RangeError('Cursor coordinates must be non-negative integers');
  }
  return '\x1b[' + (y + 1) + ';' + (x + 1) + 'H';
}

/** Format one line. A transparent background keeps the terminal's active background. */
export function at(x: number, y: number, text: string, style: Style = {}): string {
  const reset = style.bg === 'transparent' ? '22;24;27;39' : '0';
  return cursorTo(x, y) + attributes(style, reset) + Array.from(text, printable).join('') + '\x1b[' + reset + 'm';
}

/** A clipped ASCII drawing surface. Coordinates start at (0, 0) in the top left. */
export class Canvas {
  readonly width: number;
  readonly height: number;
  #cells: Cell[];

  constructor(width: number, height: number) {
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) {
      throw new RangeError('Canvas dimensions must be positive integers');
    }
    this.width = width;
    this.height = height;
    this.#cells = new Array<Cell>(width * height).fill(blank);
  }

  /** Clear all characters. Use { bg: 'transparent' } to keep painted backgrounds. */
  clear(style?: Style): this {
    if (style) return this.fill(0, 0, this.width, this.height, ' ', style);
    this.#cells.fill(blank);
    return this;
  }

  /** Paint one cell using the first character. */
  put(x: number, y: number, char: string, style: Style = {}): this {
    return this.fill(x, y, 1, 1, char, style);
  }

  /** Paint a rectangle with a repeated character, defaulting to a space. */
  fill(x: number, y: number, width: number, height: number, char = ' ', style: Style = {}): this {
    x = Math.floor(x);
    y = Math.floor(y);
    const left = Math.max(x, 0);
    const right = Math.min(x + Math.floor(width), this.width);
    const bottom = Math.min(y + Math.floor(height), this.height);
    if (!(left < right)) return this;
    const cell: Cell = { char: printable(char.charAt(0)), sgr: attributes(style), bg: style.bg ?? 'default' };
    for (let row = Math.max(y, 0); row < bottom; row++) {
      const start = row * this.width;
      if (cell.bg === 'transparent') {
        for (let i = start + left; i < start + right; i++) this.#cells[i] = over(cell, this.#cells[i]);
      } else {
        this.#cells.fill(cell, start + left, start + right);
      }
    }
    return this;
  }

  /** Paint text including spaces. Each new line begins at x. */
  text(x: number, y: number, value: string, style: Style = {}): this {
    return this.sprite(x, y, value.split(/\r?\n/), style, '');
  }

  /** One line of ASCII, box drawing, block elements and common chart symbols. */
  label(x: number, y: number, value: string, style: Style = {}, clip?: Rect): this {
    x = Math.floor(x);
    y = Math.floor(y);
    if (y < 0 || y >= this.height || (clip && (y < clip.y || y >= clip.y + clip.rows))) return this;
    const left = clip ? Math.max(0, clip.x) : 0;
    const right = clip ? Math.min(this.width, clip.x + clip.columns) : this.width;
    const sgr = attributes(style);
    const bg = style.bg ?? 'default';
    for (const symbol of value) {
      if (x >= right) break;
      if (x >= left) {
        const char = (symbol >= '─' && symbol <= '▟') || '·…↑↓←→▲▼●○✕'.includes(symbol)
          ? symbol : printable(symbol);
        const i = y * this.width + x;
        this.#cells[i] = over({ char, sgr, bg }, this.#cells[i]);
      }
      x++;
    }
    return this;
  }

  /** Center each line horizontally, beginning at row y. */
  center(y: number, value: string, style: Style = {}): this {
    for (const line of value.split(/\r?\n/)) {
      this.text((this.width - [...line].length) / 2, y++, line, style);
    }
    return this;
  }

  /** Draw a stamp over the existing content. Pass '' for opaque spaces. */
  sprite(x: number, y: number, rows: readonly string[], style: Style = {}, transparent = ' '): this {
    x = Math.floor(x);
    y = Math.floor(y);
    const sgr = attributes(style);
    const bg = style.bg ?? 'default';
    for (const line of rows) {
      if (y >= this.height) break;
      if (y >= 0) {
        let col = x;
        for (const char of line) {
          if (col >= this.width) break;
          if (col >= 0 && char !== transparent) {
            const i = y * this.width + col;
            this.#cells[i] = over({ char: printable(char), sgr, bg }, this.#cells[i]);
          }
          col++;
        }
      }
      y++;
    }
    return this;
  }

  /** Outline a panel, leaving its interior untouched. */
  box(x: number, y: number, width: number, height: number, style: BoxStyle = {}): this {
    width = Math.floor(width);
    height = Math.floor(height);
    if (width < 2 || height < 2) return this;
    const right = x + width - 1;
    const bottom = y + height - 1;
    const preset = style.border ?? 'single';
    const edge = typeof preset === 'string' ? ascii.borders[preset] : preset;
    if (!edge || !edge.horizontal) throw new RangeError('Invalid box border');
    this.fill(x + 1, y, width - 2, 1, edge.horizontal, style)
        .fill(x + 1, bottom, width - 2, 1, edge.horizontal, style)
        .fill(x, y + 1, 1, height - 2, edge.vertical, style)
        .fill(right, y + 1, 1, height - 2, edge.vertical, style)
        .put(x, y, edge.topLeft, style).put(right, y, edge.topRight, style)
        .put(x, bottom, edge.bottomLeft, style).put(right, bottom, edge.bottomRight, style);
    if (style.title && width > 4) {
      const title = [...style.title].slice(0, width - 4).join('');
      this.sprite(x + 1, y, [' ' + title + ' '], style, '');
    }
    return this;
  }

  /** Draw a horizontal progress bar. Values are clamped to the range 0–1. */
  bar(x: number, y: number, width: number, value: number, style: BarStyle = {}): this {
    width = Math.floor(width);
    if (width <= 0) return this;
    const filled = Math.round(width * Math.max(0, Math.min(1, value)));
    return this.fill(x, y, filled, 1, style.filled ?? ascii.bar.filled, style)
               .fill(x + filled, y, width - filled, 1, style.empty ?? ascii.bar.empty, style);
  }

  /** Paint two vertically stacked RGB pixels per cell. The rectangle is in cells. */
  shader(x: number, y: number, width: number, height: number, shade: Shader, time = 0): this {
    x = Math.floor(x);
    y = Math.floor(y);
    const right = Math.min(this.width, x + Math.floor(width));
    const bottom = Math.min(this.height, y + Math.floor(height));
    let previous: Cell | undefined;
    let lastLower: number | undefined;
    for (let row = Math.max(0, y); row < bottom; row++) {
      const py = (row - y) * 2;
      for (let col = Math.max(0, x); col < right; col++) {
        const top = shade(col - x, py, time);
        const lower = shade(col - x, py + 1, time);
        // Flat panel backgrounds often span thousands of consecutive pixels.
        if (!previous || previous.pixel !== top || lastLower !== lower) {
          previous = pixelPair(top, lower);
          lastLower = lower;
        }
        this.#cells[row * this.width + col] = previous;
      }
    }
    return this;
  }

  /** Fit and center an RGBA image in a cell rectangle, preserving its aspect ratio. */
  image(x: number, y: number, width: number, height: number, image: RGBAImage): this {
    if (!Number.isSafeInteger(image.width) || !Number.isSafeInteger(image.height) ||
        image.width < 1 || image.height < 1 || image.data.length !== image.width * image.height * 4) {
      throw new RangeError('Expected positive image dimensions and four bytes per pixel');
    }
    width = Math.floor(width);
    height = Math.floor(height);
    if (width < 1 || height < 1) return this;
    const scale = Math.min(width / image.width, 2 * height / image.height);
    const w = Math.max(1, Math.round(image.width * scale));
    const h = Math.max(1, Math.round(image.height * scale));
    const left = Math.floor(x) + Math.floor((width - w) / 2);
    // The image may begin or end halfway through a terminal cell.
    const top = Math.floor(y) * 2 + Math.floor((2 * height - h) / 2);
    const right = Math.min(this.width, left + w);
    const bottom = Math.min(this.height, Math.ceil((top + h) / 2));
    for (let row = Math.max(0, Math.floor(top / 2)); row < bottom; row++) {
      const py = row * 2 - top;
      const y1 = Math.floor((py + 0.5) * image.height / h);
      const y2 = Math.floor((py + 1.5) * image.height / h);
      for (let col = Math.max(0, left); col < right; col++) {
        const sx = Math.floor((col - left + 0.5) * image.width / w);
        const i = row * this.width + col;
        const under = this.#cells[i];
        const upper = py >= 0 ? sample(image, sx, y1, under, true) : undefined;
        const lower = py + 1 < h ? sample(image, sx, y2, under, false) : undefined;
        if (upper !== undefined && lower !== undefined) {
          this.#cells[i] = pixelPair(upper, lower);
        } else {
          const pixel = upper ?? lower;
          if (pixel === undefined) continue;
          this.#cells[i] = over({
            char: upper !== undefined ? '\u2580' : '\u2584', pixel, bg: 'transparent',
            sgr: `\x1b[0;38;2;${channels(pixel)}m`,
          }, under);
        }
      }
    }
    return this;
  }

  /** Read the cells in row order. Later draws leave this snapshot intact. */
  snapshot(): readonly Cell[] {
    return this.#cells.slice();
  }

  /** Skip unstyled spaces by default. Explicit background transparency always applies. */
  blit(source: Canvas, x: number, y: number, transparent = true): this {
    x = Math.floor(x);
    y = Math.floor(y);
    const cells = source === this ? source.snapshot() : source.#cells;
    const right = Math.min(source.width, this.width - x);
    const bottom = Math.min(source.height, this.height - y);
    for (let row = Math.max(0, -y); row < bottom; row++) {
      for (let col = Math.max(0, -x); col < right; col++) {
        const cell = cells[row * source.width + col];
        if (transparent && cell.char === ' ' && cell.sgr === blank.sgr && cell.bg !== 'transparent') continue;
        const i = (row + y) * this.width + col + x;
        this.#cells[i] = over(cell, this.#cells[i]);
      }
    }
    return this;
  }

  /** Draw with local coordinates, clipping everything to a rectangular layer. */
  layer(x: number, y: number, width: number, height: number, draw: (part: Canvas) => void): this {
    const part = new Canvas(width, height);
    draw(part);
    return this.blit(part, x, y);
  }

  /** Rasterize along the longer axis, iterating only over its visible span. */
  line(x1: number, y1: number, x2: number, y2: number, char: string, style: Style = {}): this {
    x1 = Math.floor(x1);
    y1 = Math.floor(y1);
    x2 = Math.floor(x2);
    y2 = Math.floor(y2);
    const steep = Math.abs(y2 - y1) > Math.abs(x2 - x1);
    const a = steep ? y1 : x1;
    const b = steep ? y2 : x2;
    if (a === b) return this.put(x1, y1, char, style);
    const end = Math.min(steep ? this.height - 1 : this.width - 1, Math.max(a, b));
    for (let i = Math.max(0, Math.min(a, b)); i <= end; i++) {
      const t = (i - a) / (b - a);
      const j = Math.round(steep ? x1 + t * (x2 - x1) : y1 + t * (y2 - y1));
      this.put(steep ? j : i, steep ? i : j, char, style);
    }
    return this;
  }

  /** Return plain text rows without terminal escape sequences. */
  toString(): string {
    const lines: string[] = [];
    for (let i = 0; i < this.#cells.length; i += this.width) {
      lines.push(this.#cells.slice(i, i + this.width).map(cell => cell.char).join(''));
    }
    return lines.join('\n');
  }
}
