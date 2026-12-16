# tuirndr

Draw colored ASCII in an ANSI terminal with TypeScript and Node.js 24+. The library, Node demo, and tests use only built-in modules. Native compilation is optional.

## Play Dockshift

From the project directory, run `npm run play` in a terminal. Use at least 42 columns and 14 rows. At 76 by 22 the game adds a title scene, animated sprites, starfield, player lighting, and docking sparks. Try 100 by 30 for larger sprites and an animated instrument panel.

Push the amber crates onto the green docks. You can push one crate at a time. Each bay shows the minimum move count as **Par**.

| Key | Action |
| --- | --- |
| WASD | Move and push. Arrows also work in Node |
| U | Undo a move |
| R | Restart this bay |
| Enter | Start, advance after clearing a bay, or replay after the last one |
| M | Toggle motion |
| Q or Escape | Quit |

The example separates [game rules](examples/dockshift/game.ts), [drawing](examples/dockshift/view.ts), [animation](examples/dockshift/scene.ts), and [input](examples/dockshift/app.ts).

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

## Compose a moving scene

Create artwork once, then position it each frame. The layer callback receives a canvas with its own origin and bounds. The ship can fly across the edge without overwriting the surrounding border.

```ts
import { art, frameAt, mix, run } from 'tuirndr';

const frames = ['~=>', '-=>'].map(row => art([row], {
  '~': { fg: 'yellow' },
  '-': { fg: 'red' },
  '=': { fg: 'cyan' },
  '>': { fg: 'white', bold: true },
}));
let ms = 0;

run({
  fps: 24,
  tick(dt) { ms += dt; },
  draw(c) {
    c.box(0, 0, 32, 7, { fg: 'cyan' });
    c.layer(1, 1, 30, 5, sky => {
      sky.clear({ bg: '#10192f' });
      const glow = mix('#434c76', '#99ffaa', (1 + Math.sin(ms / 500)) / 2);
      sky.line(0, 4, 29, 4, '.', { fg: glow });
      sky.blit(frameAt(frames, ms, 100), (ms / 60) % 33 - 3, 2);
    });
  },
  key(key, app) { if (key.name === 'q') app.stop(); },
});
```

- `art(rows, palette)` creates a reusable canvas. Each mapped symbol takes a style and an optional replacement `char`. Unmapped symbols leave holes.
- `frameAt(frames, ms, frameMs, loop = true)` selects a canvas. Pass `false` to hold the last frame.
- `lerp(a, b, t)` and `mix('#RRGGBB', '#RRGGBB', t)` clamp the blend factor to 0–1.
- Create `const sparks = new Particles()` once. Call `sparks.burst(x, y, 'yellow')` on an event, `sparks.update(dt)` in `tick` and `sparks.draw(c)` in `draw`. Draw effects before foreground sprites to keep those sprites visible. Burst parameters after color are count, speed in cells per second and lifetime in milliseconds.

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
| `line(x1, y1, x2, y2, char, style?)` | Draw a clipped line including both endpoints |
| `blit(source, x, y, transparent = true)` | Copy a canvas. Unstyled spaces are transparent unless the last argument is false |
| `layer(x, y, width, height, draw)` | Draw into a temporary, clipped canvas and composite it over the destination |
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

## Build a native executable with scriptc

[Vercel Labs scriptc](https://github.com/vercel-labs/scriptc) is an experimental TypeScript compiler. The commands below were tested on Windows x64 with Node 24, scriptc 0.6.0 and Zig 0.17.0 on `PATH`. See the [compiler quickstart](https://scriptc.dev/docs/quickstart) for linker requirements on other platforms. The native app needs an interactive ANSI terminal. The build uses `npx` to fetch the pinned compiler, with no change to your project's dependencies.

### Build this game

In PowerShell, from the repository root, run

```powershell
zig version
npm run native
.\dockshift.exe
```

The script builds the library and runs `npx --yes scriptc@0.6.0 build examples/dockshift/native.ts --no-keep-llvm -o dockshift.exe`. The Node and native entry points call the same game code. The native adapter reads directly from stdin because scriptc lacks some Node stream methods. Use **WASD** and **Q** in the executable. Arrow keys did not register in the tested Windows terminal.

### Compile your own app

1. In this checkout, run `npm pack`. In a separate project install the resulting tarball, adjusting the path below. Copy the supplied TypeScript sources into a dedicated directory. Repeat the copy when updating tuirndr.

```powershell
npm install C:\path\to\tuirndr-0.1.0.tgz
node -e "require('node:fs').cpSync('node_modules/tuirndr/src','vendor/tuirndr',{recursive:true})"
```

2. Save this as `app.ts` next to `vendor`. For an existing project, keep the Node entry point importing `tuirndr` and use the local adapter below in your native entry point. Import the drawing helpers from the same local file throughout the native module graph.

```ts
import { run } from './vendor/tuirndr/scriptc.ts';

let x = 2;
run({
  draw(c) {
    c.box(0, 0, 30, 5).text(1, 1, 'A/D move   Q quits');
    c.put(x, 2, '@', { fg: '#00ffee', bg: 'blue' });
  },
  key(key, app) {
    if (key.name === 'd') x = Math.min(28, x + 1);
    if (key.name === 'a') x = Math.max(1, x - 1);
    if (key.name === 'q') app.stop();
  },
});
```

3. Check the program, build it, then run the binary in a terminal.

```powershell
npx --yes scriptc@0.6.0 coverage app.ts --fail-on blockers
npx --yes scriptc@0.6.0 build app.ts --no-keep-llvm -o app.exe
.\app.exe
```

The source copy matters. In the Windows test, a direct npm import from an installed `tuirndr/scriptc` could not produce a standalone executable. The local TypeScript import compiled successfully. Both the sample and Dockshift ran with Node removed from `PATH`. Check both compilation and actual keyboard input for your app, since a clean coverage report alone does not check linking or runtime behavior.

## Development

`npm test` builds the package and runs Node's test runner. `npm run build` uses Node's built-in TypeScript stripping to emit JavaScript into `dist/`. This build does not type-check. The package exposes its TypeScript sources for editor and type support.
