import { emitKeypressEvents, type Key as ReadlineKey } from 'node:readline';
import { PassThrough } from 'node:stream';
import { Canvas } from './canvas.js';
import { Renderer } from './renderer.js';
import type { App as BaseApp, Controls } from './app.js';
import { MouseDecoder, mouseOff, mouseOn, type MouseEvent } from './mouse.js';

export interface App extends BaseApp {
  /** Opt into terminal mouse tracking for the lifetime of this app. */
  mouse?(event: MouseEvent, controls: Controls): void;
}

let active = false;

/** Start a full-screen app. Keys, ticks and terminal resizes trigger a redraw. */
export function run(app: App): Controls {
  const { stdin, stdout } = process;
  if (!stdin.isTTY || !stdout.isTTY) throw new Error('tuirndr requires an interactive terminal');
  if (active) throw new Error('A terminal app is already running');
  const fps = app.fps ?? 30;
  if (!Number.isFinite(fps) || fps <= 0 || fps > 1000) {
    throw new RangeError('fps must be greater than 0 and at most 1000');
  }

  const wasRaw = stdin.isRaw;
  const wasFlowing = stdin.readableFlowing;
  const renderer = new Renderer();
  // Isolate readline's decoder so it can be removed without touching other listeners.
  const capture = !!app.mouse;
  const decoder = capture ? new MouseDecoder(event => guarded(() => {
    app.mouse?.(event, controls);
    redraw();
  })) : new PassThrough();
  let canvas: Canvas;
  let pending: NodeJS.Immediate | undefined;
  let interval: NodeJS.Timeout | undefined;
  let stopped = false;
  let draining = false;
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
    stdout.off('resize', redraw);
    stdout.off('drain', onDrain);
    stdin.unpipe(decoder);
    decoder.destroy();
    if (wasFlowing) stdin.resume();
    else stdin.pause();
    try {
      stdin.setRawMode(wasRaw);
    } finally {
      stdout.write((capture ? mouseOff : '') + '\x1b[0m\x1b[?25h\x1b[?1049l');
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

  function onDrain() {
    draining = false;
    redraw();
  }

  function redraw() {
    if (stopped || pending || draining) return;
    pending = setImmediate(() => {
      pending = undefined;
      guarded(() => {
        // Keep input and timers running, but coalesce paints on slow terminals.
        if (stdout.writableNeedDrain) {
          draining = true;
          stdout.once('drain', onDrain);
          return;
        }
        const { columns, rows } = stdout;
        if (!columns || !rows) return;
        if (!canvas || canvas.width !== columns || canvas.height !== rows) {
          canvas = new Canvas(columns, rows);
        } else {
          canvas.clear();
        }
        app.draw(canvas);
        if (!stopped) {
          const frame = renderer.render(canvas);
          if (frame) stdout.write(frame);
        }
      });
    });
  }

  active = true;
  guarded(() => {
    stdin.setRawMode(true);
    process.once('exit', stop);
    process.once('SIGINT', interrupt);
    process.once('SIGTERM', terminate);
    stdout.on('resize', redraw);
    stdout.write('\x1b[?1049h\x1b[?25l' + (capture ? mouseOn : ''));
    emitKeypressEvents(decoder);
    decoder.on('keypress', (text: string | undefined, key: ReadlineKey) => {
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
    });
    stdin.pipe(decoder);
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
