import { Transform, type TransformCallback } from 'node:stream';

export interface MouseEvent {
  /** Zero-based terminal cell. */
  x: number;
  y: number;
  action: 'down' | 'up' | 'move' | 'drag' | 'wheel';
  button: 'left' | 'middle' | 'right' | 'none' | 'wheelUp' | 'wheelDown' | 'wheelLeft' | 'wheelRight';
  ctrl: boolean;
  shift: boolean;
  meta: boolean;
}

const buttons = ['left', 'middle', 'right', 'none'] as const;
const wheels = ['wheelUp', 'wheelDown', 'wheelLeft', 'wheelRight'] as const;

// SGR mouse reporting, with all motion events. Disable both modes on exit.
export const mouseOn = '\x1b[?1006h\x1b[?1003h';
export const mouseOff = '\x1b[?1003l\x1b[?1006l';

/** Consume SGR reports before readline sees them, leaving keyboard bytes in order. */
export class MouseDecoder extends Transform {
  #pending = '';
  #timer?: NodeJS.Timeout;
  #receive: (event: MouseEvent) => void;

  constructor(receive: (event: MouseEvent) => void) {
    super();
    this.#receive = receive;
  }

  _transform(chunk: Buffer, encoding: BufferEncoding, done: TransformCallback): void {
    clearTimeout(this.#timer);
    // Latin-1 maps one byte to one character, even across split UTF-8 keys.
    let input = this.#pending + chunk.toString('latin1');
    this.#pending = '';
    const last = input.lastIndexOf('\x1b');
    if (last >= 0 && input.length - last <= 40) {
      const tail = input.slice(last);
      if (tail === '\x1b' || tail === '\x1b[' || /^\x1b\[<[\d;]*$/.test(tail)) {
        this.#pending = tail;
        input = input.slice(0, last);
        this.#timer = setTimeout(() => this.#flushPrefix(), tail.length < 3 ? 30 : 250);
      }
    }
    let start = 0;
    for (const match of input.matchAll(/\x1b\[<(\d+);(\d+);(\d+)([Mm])/g)) {
      if (match.index > start) this.push(Buffer.from(input.slice(start, match.index), 'latin1'));
      if (this.destroyed) return done();
      start = match.index + match[0].length;
      const code = Number(match[1]);
      const x = Number(match[2]) - 1;
      const y = Number(match[3]) - 1;
      if (code > 127 || !Number.isSafeInteger(x) || !Number.isSafeInteger(y) || x < 0 || y < 0) continue;
      const button = code & 3;
      const wheel = !!(code & 64);
      this.#receive({
        x, y,
        action: wheel ? 'wheel' : match[4] === 'm' ? 'up' :
          code & 32 ? (button === 3 ? 'move' : 'drag') : 'down',
        button: wheel ? wheels[button] : buttons[button],
        ctrl: !!(code & 16), shift: !!(code & 4), meta: !!(code & 8),
      });
      if (this.destroyed) return done();
    }
    if (start < input.length) this.push(Buffer.from(input.slice(start), 'latin1'));
    done();
  }

  #flushPrefix(): void {
    // A lone Escape can be a key. Drop a truncated mouse report.
    if (this.#pending.length < 3) this.push(Buffer.from(this.#pending, 'latin1'));
    this.#pending = '';
  }

  _flush(done: TransformCallback): void {
    clearTimeout(this.#timer);
    this.#flushPrefix();
    done();
  }

  _destroy(error: Error | null, done: (error: Error | null) => void): void {
    clearTimeout(this.#timer);
    done(error);
  }
}
