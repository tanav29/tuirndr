const palette = [
  'black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white',
  'brightBlack', 'brightRed', 'brightGreen', 'brightYellow',
  'brightBlue', 'brightMagenta', 'brightCyan', 'brightWhite',
] as const;

export type Color = (typeof palette)[number] | 'default' | number | `#${string}`;
export interface Style {
  fg?: Color;
  bg?: Color;
  bold?: boolean;
  dim?: boolean;
  underline?: boolean;
  inverse?: boolean;
}

function colorCode(color: Color, background: boolean): string {
  const base = background ? 40 : 30;
  if (typeof color === 'number') {
    if (Number.isInteger(color) && color >= 0 && color <= 255) return `${base + 8};5;${color}`;
  } else if (/^#[\da-f]{6}$/i.test(color)) {
    const rgb = Number.parseInt(color.slice(1), 16);
    return `${base + 8};2;${rgb >> 16};${(rgb >> 8) & 255};${rgb & 255}`;
  } else {
    const index = (palette as readonly string[]).indexOf(color);
    if (index !== -1) return String(base + index % 8 + (index >= 8 ? 60 : 0));
  }
  throw new RangeError(`Invalid terminal color: ${color}`);
}

function attributes(style: Style): string {
  const codes = ['0'];
  if (style.bold) codes.push('1');
  if (style.dim) codes.push('2');
  if (style.underline) codes.push('4');
  if (style.inverse) codes.push('7');
  if (style.fg !== undefined && style.fg !== 'default') codes.push(colorCode(style.fg, false));
  if (style.bg !== undefined && style.bg !== 'default') codes.push(colorCode(style.bg, true));
  return `\x1b[${codes.join(';')}m`;
}

export interface Cell {
  readonly char: string;
  readonly sgr: string;
}

export const blank: Cell = { char: ' ', sgr: attributes({}) };

// Restrict output to printable, single-cell ASCII and keep control bytes out.
function ascii(char: string): string {
  if (char === '') return ' ';
  return char >= ' ' && char <= '~' ? char : '?';
}

export function cursorTo(x: number, y: number): string {
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y) || x < 0 || y < 0) {
    throw new RangeError('Cursor coordinates must be non-negative integers');
  }
  return '\x1b[' + (y + 1) + ';' + (x + 1) + 'H';
}

/** Format one line for direct output without clearing the screen. */
export function at(x: number, y: number, text: string, style: Style = {}): string {
  return cursorTo(x, y) + attributes(style) + Array.from(text, ascii).join('') + blank.sgr;
}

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

  clear(style?: Style): this {
    this.#cells.fill(style ? { char: ' ', sgr: attributes(style) } : blank);
    return this;
  }

  /** Coordinates start at (0, 0) in the top-left corner. */
  put(x: number, y: number, char: string, style: Style = {}): this {
    return this.fill(x, y, 1, 1, char, style);
  }

  fill(x: number, y: number, width: number, height: number, char = ' ', style: Style = {}): this {
    x = Math.floor(x);
    y = Math.floor(y);
    const left = Math.max(x, 0);
    const right = Math.min(x + Math.floor(width), this.width);
    const bottom = Math.min(y + Math.floor(height), this.height);
    if (!(left < right)) return this;
    const cell = { char: ascii(char.charAt(0)), sgr: attributes(style) };
    for (let row = Math.max(y, 0); row < bottom; row++) {
      const start = row * this.width;
      this.#cells.fill(cell, start + left, start + right);
    }
    return this;
  }

  text(x: number, y: number, value: string, style: Style = {}): this {
    return this.sprite(x, y, value.split(/\r?\n/), style, '');
  }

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
    for (const line of rows) {
      if (y >= this.height) break;
      if (y >= 0) {
        let col = x;
        for (const char of line) {
          if (col >= this.width) break;
          if (col >= 0 && char !== transparent) {
            this.#cells[y * this.width + col] = { char: ascii(char), sgr };
          }
          col++;
        }
      }
      y++;
    }
    return this;
  }

  box(x: number, y: number, width: number, height: number, style: Style = {}): this {
    width = Math.floor(width);
    height = Math.floor(height);
    if (width < 2 || height < 2) return this;
    const right = x + width - 1;
    const bottom = y + height - 1;
    this.fill(x + 1, y, width - 2, 1, '-', style)
        .fill(x + 1, bottom, width - 2, 1, '-', style)
        .fill(x, y + 1, 1, height - 2, '|', style)
        .fill(right, y + 1, 1, height - 2, '|', style);
    return this.put(x, y, '+', style).put(right, y, '+', style)
               .put(x, bottom, '+', style).put(right, bottom, '+', style);
  }

  /** A shallow snapshot is sufficient because drawing replaces whole cells. */
  snapshot(): readonly Cell[] {
    return this.#cells.slice();
  }

  /** Composite a canvas at a local origin. Only unstyled spaces are transparent. */
  blit(source: Canvas, x: number, y: number, transparent = true): this {
    x = Math.floor(x);
    y = Math.floor(y);
    const cells = source === this ? source.snapshot() : source.#cells;
    const right = Math.min(source.width, this.width - x);
    const bottom = Math.min(source.height, this.height - y);
    for (let row = Math.max(0, -y); row < bottom; row++) {
      for (let col = Math.max(0, -x); col < right; col++) {
        const cell = cells[row * source.width + col];
        if (transparent && cell.char === ' ' && cell.sgr === blank.sgr) continue;
        this.#cells[(row + y) * this.width + col + x] = cell;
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

  toString(): string {
    const lines: string[] = [];
    for (let i = 0; i < this.#cells.length; i += this.width) {
      lines.push(this.#cells.slice(i, i + this.width).map(cell => cell.char).join(''));
    }
    return lines.join('\n');
  }
}
