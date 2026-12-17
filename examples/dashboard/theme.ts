import { blend, hex, PixelBuffer, type Style } from 'tuirndr';

export const PANEL = 0x0a0a0a;
export const RAISED = 0x1f1f1f;
export const GRID = 0x1a1a1a;
export const WHITE = 0xffffff;
export const TEXT = 0xededed;
export const MUTED = 0xa1a1a1;
export const FAINT = 0x6e6e6e;
export const BLUE = 0x52a8ff;
export const TEAL = 0x0ac7b4;
export const GREEN = 0x62c073;
export const AMBER = 0xffb224;
export const RED = 0xff6166;

export function ink(fg: number, bg = PANEL, bold = false): Style {
  return { fg: hex(fg), bg: hex(bg), bold };
}

export const title = ink(WHITE, PANEL, true);
export const muted = ink(MUTED);
export const faint = ink(FAINT);
export const bare = { fg: hex(MUTED) };
export const hint = { fg: hex(FAINT) };

export function surface(columns: number, rows: number) {
  const p = new PixelBuffer(columns, rows).clear(PANEL);
  for (const x of [0, columns - 1]) {
    p.dot(x, 0, 0).dot(x, p.height - 1, 0);
  }
  return p;
}

/** A thin bar, a pixel tall: its track, and what's filled of it, brighter toward its end. */
export function bar(p: PixelBuffer, left: number, y: number, width: number, share: number, color: number) {
  p.fill(left, y, width, 1, RAISED);
  const filled = Math.max(0, Math.min(1, share)) * width;
  for (let x = 0; x < filled; x++) {
    const tone = blend(blend(color, PANEL, 0.6), color, (x + 1) / filled);
    p.dot(left + x, y, tone, Math.min(0.999, filled - x));
  }
}

// Digits three pixels across and five down, with each row encoded in three bits.
const GLYPHS = [
  [7, 5, 5, 5, 7],
  [2, 6, 2, 2, 7],
  [7, 1, 7, 4, 7],
  [7, 1, 7, 1, 7],
  [5, 5, 7, 1, 1],
  [7, 4, 7, 1, 7],
  [7, 4, 7, 5, 7],
  [7, 1, 1, 2, 2],
  [7, 5, 7, 5, 7],
  [7, 5, 7, 1, 7],
];

/** Writes a number in pixels and returns how many it took across. */
export function digits(p: PixelBuffer, left: number, top: number, value: string, color: number) {
  let x = left;
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code === 0x2c || code === 0x2e) {
      p.fill(x, top + 4, 1, code === 0x2c ? 2 : 1, color);
      x += 2;
      continue;
    }
    const glyph = GLYPHS[code - 0x30];
    if (glyph) {
      for (let row = 0; row < 5; row++) {
        const bits = glyph[row] ?? 0;
        for (let column = 0; column < 3; column++) {
          if (bits & (4 >> column)) {
            p.dot(x + column, top + row, color);
          }
        }
      }
    }
    x += 4;
  }
  return x - left - 1;
}
