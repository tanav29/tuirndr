import type { App } from 'tuirndr/scriptc';
import { Game } from './game.ts';
import { Motion, title } from './scene.ts';
import { draw } from './view.ts';

export function dockshift(showArrows = true): App {
  let game = new Game();
  const motion = new Motion();
  let launching = true;
  return {
    fps: 24,
    draw(canvas) {
      if (launching && canvas.width >= 76 && canvas.height >= 22) {
        title(canvas, motion.time, motion.enabled, showArrows);
      } else {
        draw(canvas, game, motion, showArrows);
      }
    },
    tick: ms => motion.tick(ms),
    key({ name }, app) {
      if (name !== 'm') launching = false;
      switch (name) {
        case 'q': case 'escape': return app.stop();
        case 'u': motion.settle(); return game.undo();
        case 'r': motion.settle(); return game.reset();
        case 'm':
          motion.settle();
          motion.enabled = !motion.enabled;
          return;
        case 'return': case 'enter':
          if (game.solved) {
            motion.settle();
            game = new Game(game.last ? 0 : game.index + 1);
          }
          return;
        default: motion.move(game, name);
      }
    },
  };
}
