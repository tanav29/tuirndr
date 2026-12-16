import { blank, cursorTo, type Canvas, type Cell } from './canvas.js';

/** One renderer per output surface. Write its return value as a single chunk. */
export class Renderer {
  #previous: readonly Cell[] = [];
  #width = 0;

  /** Force a complete repaint on the next render, e.g. after external output. */
  reset(): void {
    this.#previous = [];
  }

  render(canvas: Canvas): string {
    const cells = canvas.snapshot();
    const width = canvas.width;
    const repaint = this.#width !== width || this.#previous.length !== cells.length;
    let output = repaint ? '\x1b[0m\x1b[2J' : '';
    let next = -1;
    let sgr = blank.sgr;
    for (let i = 0; i < cells.length; i++) {
      const old = repaint ? blank : this.#previous[i];
      const cell = cells[i];
      if (cell.char === old.char && cell.sgr === old.sgr) continue;
      // Move explicitly at row boundaries, even on terminals with wrap disabled.
      if (i !== next || i % width === 0) {
        output += cursorTo(i % width, Math.floor(i / width));
      }
      if (sgr !== cell.sgr) {
        output += cell.sgr;
        sgr = cell.sgr;
      }
      output += cell.char;
      next = i + 1;
    }
    this.#width = width;
    this.#previous = cells;
    return sgr === blank.sgr ? output : output + blank.sgr;
  }
}
