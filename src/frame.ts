import type { Canvas } from './canvas.js';
import type { Rect } from './layout.js';
import type { App } from './terminal.js';

export interface Frame {
  canvas: Canvas;
  rect: Rect;
  /** Animation time and elapsed time since the previous draw, in milliseconds. */
  time: number;
  delta: number;
  /** Measured draws per second over the last complete interval. */
  fps: number;
  /** Last mouse position in cells, or (-1, -1) before the first event. */
  pointer: { x: number; y: number };
}

export interface FrameOptions {
  view(frame: Frame): void;
  fps?: number;
  mouse?: boolean | App['mouse'];
  key?: App['key'];
}

/** Adapt an animated view to run(). Ticks can coalesce into a single draw. */
export function frameApp(options: FrameOptions): App {
  let time = 0;
  let last = 0;
  let start = 0;
  let draws = 0;
  let fps = 0;
  let pointer = { x: -1, y: -1 };
  const mouse = options.mouse;
  return {
    fps: options.fps,
    key: options.key,
    mouse: mouse ? (event, controls) => {
      pointer = { x: event.x, y: event.y };
      if (typeof mouse === 'function') mouse(event, controls);
    } : undefined,
    tick(ms) { time += ms; },
    draw(canvas) {
      if (time - start >= 1000) {
        fps = Math.round(draws * 1000 / (time - start));
        draws = 0;
        start = time;
      }
      draws++;
      const rect = { x: 0, y: 0, columns: canvas.width, rows: canvas.height };
      options.view({ canvas, rect, time, delta: time - last, fps, pointer });
      last = time;
    },
  };
}
