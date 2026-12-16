import { run } from 'tuirndr';
import { Game } from './game.ts';
import { draw } from './view.ts';

let game = new Game();
run({
  draw: canvas => draw(canvas, game),
  key({ name }, app) {
    switch (name) {
      case 'q': case 'escape': return app.stop();
      case 'u': return game.undo();
      case 'r': return game.reset();
      case 'return': case 'enter':
        if (game.solved) game = new Game(game.last ? 0 : game.index + 1);
        return;
      default: game.move(name);
    }
  },
});
