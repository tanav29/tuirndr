import { emitKeypressEvents, type Key as ReadlineKey } from 'node:readline';
import { Canvas } from './canvas.js';
import { Renderer } from './renderer.js';

export interface Key {
  name: string;
  text: string;
  ctrl: boolean;
  shift: boolean;
  meta: boolean;
}

export interface Controls {
  /** Schedule a draw. Multiple requests in the same turn are combined. */
  redraw(): void;
  stop(): void;
}

export interface App {
  draw(canvas: Canvas): void;
  key?(key: Key, controls: Controls): void;
  tick?(elapsedMs: number, controls: Controls): void;
  fps?: number;
}

let active = false;

/** Start a full-screen app. Keys, ticks and terminal resizes trigger a redraw. */
export function run(app: App): Controls {

  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('tuirndr requires an interactive terminal');
  if (active) throw new Error('A terminal app is already running');
  const fps = app.fps ?? 30;
  if (!Number.isFinite(fps) || fps <= 0 || fps > 1000) {
    throw new RangeError('fps must be greater than 0 and at most 1000');
  }

  const wasRaw = !!process.stdin.isRaw;
  const wasFlowing = false;
  const renderer = new Renderer();
  let canvas: Canvas;
  let pending: ReturnType<typeof setImmediate> | undefined;
  let interval: ReturnType<typeof setInterval> | undefined;
  let stopped = false;
  const controls = { stop, redraw };

  function stop() {
    if (stopped) return;
    stopped = true;
    active = false;
    clearImmediate(pending);
    clearInterval(interval);
    process.off('exit', stop);
    process.off('SIGINT', interrupt);
    process.off('SIGTERM', terminate);
    process.stdout.off('resize', redraw);

    if (wasFlowing) process.stdin.resume();
    else process.stdin.pause();
    try {
      process.stdin.setRawMode(wasRaw);
    } finally {
      process.stdout.write('\x1b[0m\x1b[?25h\x1b[?1049l');
    }
  }

  function interrupt() {
    stop();
    process.exitCode = 130;
  }

  function terminate() {
    stop();
    process.exitCode = 143;
  }

  function guarded(callback: () => void) {
    if (stopped) return;
    try {
      callback();
    } catch (error) {
      stop();
      throw error;
    }
  }

  function redraw() {
    if (stopped || pending) return;
    pending = setImmediate(() => {
      pending = undefined;
      guarded(() => {
        const columns = process.stdout.columns, rows = process.stdout.rows;
        if (!columns || !rows) return;
        if (!canvas || canvas.width !== columns || canvas.height !== rows) {
          canvas = new Canvas(columns, rows);
        } else {
          canvas.clear();
        }
        app.draw(canvas);
        if (!stopped) {
          const frame = renderer.render(canvas);
          if (frame) process.stdout.write(frame);
        }
      });
    });
  }

  function onKey(text: string | undefined, key: ReadlineKey) {
      if (stopped) return;
      if (key.ctrl && key.name === 'c') return interrupt();
      guarded(() => {
        app.key?.({
          name: key.name ?? text ?? '',
          text: text ?? '',
          ctrl: !!key.ctrl,
          shift: !!key.shift,
          meta: !!key.meta,
        }, controls);
        redraw();
      });
  }

  active = true;
  guarded(() => {
    process.stdin.setRawMode(true);
    process.once('exit', stop);
    process.once('SIGINT', interrupt);
    process.once('SIGTERM', terminate);
    process.stdout.on('resize', redraw);
    process.stdout.write('\x1b[?1049h\x1b[?25l');
    emitKeypressEvents(process.stdin);
    process.stdin.on('keypress', onKey);
    process.stdin.resume();
    if (app.tick) {
      let last = performance.now();
      interval = setInterval(() => guarded(() => {
        const now = performance.now();
        app.tick?.(now - last, controls);
        last = now;
        redraw();
      }), 1000 / fps);
    }
    redraw();
  });
  return controls;
}
