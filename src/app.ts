import type { Canvas } from './canvas.js';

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
