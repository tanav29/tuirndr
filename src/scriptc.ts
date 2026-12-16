import { emitKeypressEvents } from 'node:readline';
import { Canvas } from './canvas.js';
import { Renderer } from './renderer.js';
import type { App, Controls } from './app.js';

export { ascii, type Border } from './ascii.js';
export { rgb, type RGBAImage, type Shader } from './canvas.js';
export { at, Canvas, cursorTo, type Background, type BarStyle, type BoxStyle, type Cell, type Color, type Style } from './canvas.js';
export { Renderer } from './renderer.js';
export type { App, Controls, Key } from './app.js';

// scriptc implements keypress on stdin directly. Its stream API lacks the
// pipe/unpipe lifecycle used to isolate the decoder in the Node adapter.
export function run(app: App): Controls {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('An interactive terminal is required');
  const fps = app.fps ?? 30;
  if (!Number.isFinite(fps) || fps <= 0 || fps > 1000) throw new RangeError('Invalid fps');
  const renderer = new Renderer();
  const raw = !!process.stdin.isRaw;
  let canvas = new Canvas(1, 1);
  let stopped = false;
  let timer: ReturnType<typeof setInterval> | undefined;

  function stop() {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    process.stdin.pause();
    process.stdin.setRawMode(raw);
    process.stdout.write('\x1b[0m\x1b[?25h\x1b[?1049l');
  }

  function redraw() {
    if (stopped) return;
    const w = process.stdout.columns;
    const h = process.stdout.rows;
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) canvas = new Canvas(w, h);
    else canvas.clear();
    app.draw(canvas);
    if (!stopped) {
      const output = renderer.render(canvas);
      if (output) process.stdout.write(output);
    }
  }

  const controls = { redraw, stop };
  process.once('exit', stop);
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  process.stdin.setRawMode(true);
  process.stdout.write('\x1b[?1049h\x1b[?25l');
  process.stdout.on('resize', redraw);
  emitKeypressEvents(process.stdin);
  process.stdin.on('keypress', (text, key) => {
    if (stopped) return;
    if (key.ctrl && key.name === 'c') return stop();
    app.key?.({
      name: key.name ?? text ?? '', text: text ?? '',
      ctrl: !!key.ctrl, shift: !!key.shift, meta: !!key.meta,
    }, controls);
    redraw();
  });
  redraw();
  if (app.tick) {
    let last = performance.now();
    timer = setInterval(() => {
      const now = performance.now();
      app.tick?.(now - last, controls);
      last = now;
      redraw();
    }, 1000 / fps);
  }
  process.stdin.resume();
  return controls;
}
export { art, frameAt, lerp, mix, Particles, Spring, type Palette, type RGB } from './effects.js';
