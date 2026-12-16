# tuirndr

Draw colored ASCII in an ANSI terminal with TypeScript and Node.js 24+. There are no runtime, build, or test dependencies to install.

## Play Dockshift

From the project directory, run `npm run play` in a terminal. Use at least 42 columns and 14 rows. The larger board appears at 76 by 22.

Push the amber crates onto the green docks. You can push one crate at a time. Each bay shows the minimum move count as **Par**.

| Key | Action |
| --- | --- |
| Arrows or WASD | Move and push |
| U | Undo a move |
| R | Restart this bay |
| Enter | Advance after clearing a bay, or replay after the last one |
| Q or Escape | Quit |

The example separates [game rules](examples/dockshift/game.ts), [drawing](examples/dockshift/view.ts), and [input](examples/dockshift/main.ts).

## Draw one character

Run `npm run build` before using the package from this checkout. To install it in another project, run `npm pack` here and `npm install /path/to/tuirndr-0.1.0.tgz` in that project.

```ts
import { at } from 'tuirndr';

process.stdout.write(at(10, 4, '@', { fg: '#4de6f2', bg: 'blue', bold: true }));
```

Coordinates are zero-based. This puts `@` in column 11, row 5. `at` returns an ANSI string that moves the cursor, writes one line and resets the style. It leaves the rest of the screen intact. The terminal handles wrapping. Use `cursorTo(x, y)` for just the cursor sequence.

## Make an interactive app

```ts
import { run } from 'tuirndr';

let x = 4;
run({
  draw(c) {
    c.box(0, 0, c.width, c.height, { fg: 'cyan' });
    c.center(1, 'Left / Right to move, Q to quit');
    x = Math.max(1, Math.min(c.width - 2, x));
    c.put(x, 3, '@', { fg: 'black', bg: '#ffbb54' });
  },
  key({ name }, app) {
    if (name === 'left') x--;
    if (name === 'right') x++;
    if (name === 'q') app.stop();
  },
});
```

`run` uses an alternate screen, hides the cursor and reads keys in raw mode. It requires interactive stdin and stdout. The app draws once at startup and again on input or resize. Each draw starts with a blank canvas. Only changed cells go to the terminal.

- `key(key, controls)` receives `name`, `text`, `ctrl`, `shift` and `meta`. Ctrl+C exits automatically.
- Add `tick(elapsedMs, controls)` to update and redraw on a timer. Set `fps` to change the default of 30 updates per second. Without `tick` there is no timer.
- `run` returns the same controls object passed to the callbacks. Use `redraw()` for external updates and `stop()` to restore the terminal. Keep drawing and key handlers synchronous.

## Canvas

Create a `new Canvas(width, height)` or draw on the one supplied by `run`. All drawing methods return the canvas for chaining. Coordinates round down. Drawing outside the canvas is clipped.

| Method | Effect |
| --- | --- |
| `put(x, y, char, style?)` | Set one cell |
| `text(x, y, text, style?)` | Draw text, starting each new line at x |
| `center(y, text, style?)` | Center each line horizontally |
| `fill(x, y, width, height, char?, style?)` | Paint a rectangle, using spaces by default |
| `box(x, y, width, height, style?)` | Outline a rectangle with `+`, `-` and `\|` |
| `sprite(x, y, rows, style?, transparent?)` | Stamp an array of strings. Spaces are transparent by default. Pass `''` to paint them |
| `clear(style?)` | Replace the whole canvas with spaces |
| `toString()` | Return plain rows of text for snapshots or tests |

A style accepts `fg`, `bg`, `bold`, `dim`, `underline` and `inverse`. Colors can be `'default'`, any of the 16 ANSI names (`'red'`, `'brightRed'`, etc.), palette indexes 0–255, or `'#RRGGBB'`. RGB fidelity depends on the terminal. Non-ASCII characters and control bytes become `?` to keep cell positions predictable.

## Render manually

```ts
import { Canvas, Renderer } from 'tuirndr';

const c = new Canvas(32, 8);
const renderer = new Renderer();
c.box(0, 0, 32, 8).text(2, 1, 'Ready', { fg: 'green' });
process.stdout.write(renderer.render(c));
c.put(10, 3, '*', { fg: 214 });
process.stdout.write(renderer.render(c));
```

Use one renderer per screen. Its first frame clears the terminal. Subsequent calls compare against the previous frame and return an empty string if nothing changed. A new canvas size or `renderer.reset()` forces a full repaint. Avoid mixing direct writes with a running app because they invalidate the renderer's view of the screen.

## Development

`npm test` builds the package and runs Node's test runner. `npm run build` uses Node's built-in TypeScript stripping to emit JavaScript into `dist/`. This build does not type-check. The package exposes its TypeScript sources for editor and type support.
