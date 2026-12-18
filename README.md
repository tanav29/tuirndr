# tuirndr

Draw colored ASCII, truecolor graphics and interactive dashboards in an ANSI terminal with Node.js 24+. The package includes TypeScript declarations and has zero runtime dependencies.

## Examples in action

![Four terminal demos in a 2×2 grid. Top row shows Service Dashboard and Sunset. Bottom row shows Dockshift and Sort Lab.](docs/media/examples.gif)

[Watch the full-resolution MP4](docs/media/examples.mp4)

## Quick start

From this checkout, run `npm ci` once, then `npm run demo` to try the [audio panel](examples/panel.ts). Use the left and right arrows to adjust the meter, M to toggle mute and Q to quit. The demo keeps its own state and leaves your system volume alone.

To use the library in another project, run `npm pack` here, then `npm install /path/to/tuirndr-0.2.0.tgz` in that project. Save this example as `panel.mts` and run `node panel.mts`.

```ts
import { ascii, run, type Style } from 'tuirndr';

const label: Style = { fg: 'white', bg: 'transparent' };

run({
  draw(c) {
    c.fill(0, 0, 30, 5, ' ', { bg: '#152237' })
      .box(0, 0, 30, 5, { ...label, border: 'rounded', title: 'Release' })
      .text(2, 1, ascii.checkbox.checked + ' Build', label)
      .bar(2, 2, 20, 0.65, { fg: 'cyan', bg: 'transparent' })
      .text(23, 2, '65%', label)
      .text(2, 3, 'Q to quit', label);
  },
  key({ name }, app) { if (name === 'q') app.stop(); },
});
```

For JavaScript, remove `, type Style` and `: Style` and save the file as `panel.mjs`.

### Run the service dashboard

Run `npm run dashboard` from this checkout in an interactive truecolor terminal. The [dashboard](examples/dashboard/app.ts) uses a [local traffic simulation](examples/dashboard/model.ts) and starts with a minute of samples. It makes no network calls.

- Hover over **Edge requests** to inspect a time, request rate and cache hit rate. The cursor moves automatically until you move the mouse. Hover over **Requests by hour** to inspect a two-hour bucket.
- Press **Space** to pause or resume. **Tab** and **Shift+Tab** switch views. You can also click the tabs on wide terminals. **Q** or **Esc** exits.
- **Logs** samples the chart once a second. **Deployments** shows the build history. **Firewall** previews how many requests a simulated 1,600 req/s limit would block.

The compact view needs 40 columns and 21 rows. At 80×24 you get two metrics and the main chart. Try 150×36 or larger for all panels, or 187×44 to see the full week and deployment messages.

### Run the system monitor

Run `npm run btop` in an interactive truecolor terminal with Node.js 24+. The [btop·x example](examples/btop/app.ts) reads live CPU, memory, network, disk and process data from your operating system with no extra packages. On Windows it polls PowerShell and .NET in the background; on Linux and macOS it uses `ps`, `/proc/net/dev` or `netstat`, and `df`. The monitor stops its background work when you quit.

| Key | Action |
| --- | --- |
| Q or Escape | Quit |
| Space | Pause or resume data sampling. The animation keeps running while paused |
| Tab or T | Cycle themes: Neon, Sunset, Ocean, Matrix, Candy. Shift+Tab steps back |
| C, M, P, N | Sort processes by CPU, memory, PID or name |
| Up / Down, J / K | Select a process |
| PageUp / PageDown | Move one screen of processes |
| Mouse wheel / click | Scroll the selection or pick a process row |
| Pointer over the CPU chart | Show the historical value and time offset |

The layout adapts to the terminal size. At 60×22 you get CPU, memory, network and the process list; from 80×24 the process table adds CPU bars; at 96×26 and larger the **System** panel adds disks, host details and network totals. Below 60×22 the monitor asks you to resize. History charts hold 90 seconds of samples.

The example is split into [collection](examples/btop/collect.ts), [themes](examples/btop/theme.ts), [paint helpers](examples/btop/paint.ts), [panel views](examples/btop/view.ts), and [input handling](examples/btop/app.ts). `btop()` accepts any `Monitor`, which is how the tests run it with a deterministic fake sampler.

### Transparent backgrounds

`bg: 'transparent'` changes the character and its text attributes while keeping **each cell's background**. Draw the background first. Text can cross a gradient or a selection highlight without having to calculate those colors again.

```ts
import { Canvas } from 'tuirndr';

const c = new Canvas(8, 1).clear({ bg: 'blue' });
c.fill(0, 0, 4, 1, ' ', { bg: 'green' });
c.text(0, 0, 'Loading!', { fg: 'white', bg: 'transparent' });
// "Load" stays on green and "ing!" stays on blue.
```

- Omit `bg` or use `bg: 'default'` to paint the terminal default. A fresh canvas also displays the terminal default wherever no background has been painted.
- A space in `text` replaces the old character. A space in `sprite` skips the cell entirely by default. This is independent of background transparency.
- A transparent character drawn on a fresh layer or in `art` inherits its background when composited. You can reuse the same art over different colors. Each `run` frame starts blank.
- Direct `at` output can keep the terminal's **active** ANSI background. It cannot read colors already painted at the cursor position. Use a canvas for that.

### ASCII helpers

Import `ascii` from `tuirndr` or `tuirndr/scriptc`. Use single characters with `put` and multi-character labels with `text`.

| Helper | Usage |
| --- | --- |
| `ascii.borders` | Pass `border: 'single'`, `'double'`, `'rounded'` or `'dotted'` to `box`. Customize with `border: { ...ascii.borders.single, horizontal: '~' }` |
| `ascii.arrows` | `up`, `right`, `down`, `left` for navigation |
| `ascii.checkbox` | `checked` and `unchecked` for `[x]` and `[ ]` |
| `ascii.radio` | `selected` and `unselected` for `(*)` and `( )` |
| `ascii.bar` | `filled` and `empty` default to `#` and `-` |
| `ascii.spinner` | Cycle through frames with `ascii.spinner[Math.floor(ms / 100) % ascii.spinner.length]` |
| `ascii.shades` | A density ramp from a space to `@` |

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

## Run Sort Lab

Run `npm run sort` in a truecolor terminal with at least 40 columns and 15 rows. [Sort Lab](examples/sort-lab.ts) visualizes insertion and selection sort on the same set of values. It counts comparisons and swaps and highlights the pair involved in each step.

| Key | Action |
| --- | --- |
| Space | Run or pause. Run again after completion to replay |
| Enter | Pause and advance one step |
| Tab | Switch algorithms and restore the starting order |
| Left / Right | Adjust playback speed |
| N / R | Shuffle the values or reset to the current shuffle |
| Q / Escape | Quit |

## Draw one character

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

### Mouse controls in Node

Add a `mouse` callback to `run` to enable [mouse input](https://tui-sdk.dev/docs/concepts/input) in terminals with SGR mouse reporting. While tracking is active, use your terminal's selection modifier to select text. Stopping the app disables tracking. Leave the callback out to keep the terminal's usual behavior.

```ts
import { run } from 'tuirndr';

let x = 0, y = 0;
run({
  draw(c) { c.put(x, y, '@', { fg: 'cyan' }); },
  mouse(event) {
    if (event.button === 'left' && (event.action === 'down' || event.action === 'drag')) {
      x = event.x;
      y = event.y;
    }
  },
  key({ name }, app) { if (name === 'q') app.stop(); },
});
```

`mouse(event, controls)` triggers a redraw like `key`. The exported `MouseEvent` includes zero-based cell coordinates `x` and `y`, modifiers `shift`, `ctrl` and `meta`, and these fields.

| Action | Button |
| --- | --- |
| `down`, `up`, `drag` | `left`, `middle`, `right` |
| `move` | `none` |
| `wheel` | `wheelUp`, `wheelDown`, `wheelLeft`, `wheelRight` |

The `tuirndr/scriptc` adapter supports keyboard input only.

## Animated views and charts

The Node entry point exports `frameApp` for views that need elapsed time, a pointer and a layout that follows the terminal size. It returns an ordinary app for `run`.

```ts
import { frameApp, PixelBuffer, run, split } from 'tuirndr';

run(frameApp({
  fps: 30,
  mouse: true,
  view({ canvas, rect, time, pointer }) {
    const [header, plot] = split(rect, 'rows', [1, -1]);
    canvas.label(0, 0, '● Traffic   Q quits', { fg: '#52a8ff' }, header);
    if (!plot.rows) return;
    const pixels = new PixelBuffer(plot.columns, plot.rows).clear(0x0a0a0a);
    pixels.area({ ...plot, y: 0 }, x => 0.5 + 0.3 * Math.sin(x / 8 + time / 500), 0x52a8ff);
    pixels.draw(canvas, plot.x, plot.y);
    if (pointer.y >= plot.y) canvas.label(pointer.x, pointer.y, '●', { bg: 'transparent' }, plot);
  },
  key({ name }, app) { if (name === 'q') app.stop(); },
}));
```

- `Frame` supplies `canvas`, `rect`, animation `time` and `delta` in milliseconds, measured `fps` and `pointer`. The pointer starts at `(-1, -1)`. Set `mouse: true` for tracking or supply a mouse callback to handle clicks too. Input can redraw with zero delta. If output falls behind, ticks accumulate until the next draw.
- A `Rect` has `x`, `y`, `columns` and `rows` in cells. `split(rect, 'columns' | 'rows', sizes, gap = 0)` reserves fixed sizes and distributes free space by negative weights. For example, `[20, -2, -1]` gives the first part 20 cells and divides the rest 2 to 1. Oversized parts clip at the parent edge and can have zero size.
- `new PixelBuffer(columns, rows)` creates a black layer. Its `width` and `height` are in pixels, with two vertical pixels per cell. Use `clear(color?)`, `dot(x, y, color, alpha = 1)`, `fill(x, y, width, height, color)` and `get(x, y)` with packed `0xRRGGBB` colors. `blend(from, to, fraction)` interpolates packed colors and `hex(color)` converts one for a text style.
- `area(rect, sample, color, opacity = 0.4, fade = 0)` draws a gradient in a local **cell** rectangle. The callback receives a zero-based column and returns a height from 0 to 1. Set `fade` to the number of leading columns to fade in. Layer multiple series from tallest to shortest. `draw(canvas, x = 0, y = 0)` paints the pixels at a cell offset, then the outlines at eighth-cell resolution. Draw labels last. Reuse the buffer with `clear()` to reset pixels and outlines.

## Compose a moving scene

Create artwork once, then position it each frame. The layer callback receives a canvas with its own origin and bounds. The ship can fly across the edge without overwriting the surrounding border.

```ts
import { art, frameAt, mix, run } from 'tuirndr';

const frames = ['~=>', '-=>'].map(row => art([row], {
  '~': { fg: 'yellow', bg: 'transparent' },
  '-': { fg: 'red', bg: 'transparent' },
  '=': { fg: 'cyan', bg: 'transparent' },
  '>': { fg: 'white', bg: 'transparent', bold: true },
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
      sky.line(0, 4, 29, 4, '.', { fg: glow, bg: 'transparent' });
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

## Spring motion

Use a `Spring` for a moving cursor, sliding panel or meter. It keeps its velocity when the target changes, as in the [TUI SDK motion guide](https://tui-sdk.dev/docs/guides/motion). Higher frequencies move faster. The default is 2.5 Hz.

```ts
import { run, Spring } from 'tuirndr';

const cursor = new Spring(0);
run({
  tick(ms) { cursor.update(ms); },
  draw(c) { c.put(Math.round(cursor.value * (c.width - 1)), 0, '@'); },
  key({ name }, app) {
    if (name === 'space') cursor.to(1 - cursor.target);
    if (name === 'q') app.stop();
  },
});
```

`update(ms)` takes elapsed milliseconds and returns the new value. Read `value` while drawing and `settled` to check whether motion has finished.

## Pixel shaders

Run `npm run sunset` in a UTF-8 truecolor terminal for an animated sunset with rippling water. Drag or use the left and right arrows to move the sun. The wheel changes its size, Space pauses the waves and Q quits.

The rectangle uses cell coordinates. Inside it, the shader sees local pixel coordinates starting at (0, 0), with **two pixels per row**. Each cell uses an upper half block (`▀`) with the upper color in the foreground and the lower color in the background. Transparent text over a shader keeps that lower color.

```ts
import { Canvas, rgb } from 'tuirndr';

const sky = new Canvas(40, 10);
sky.shader(0, 0, 40, 10, (x, y, time) =>
  rgb(x / 39, y / 19, 0.5 + 0.5 * Math.cos(time)), 1.5);
```

Return a packed color such as `0xff8030` or use `rgb(r, g, b)` with channels clamped to 0–1. The optional last argument passes time in seconds to the callback, defaulting to zero. Clipping skips offscreen pixels without shifting the pattern. The [TUI SDK graphics guide](https://tui-sdk.dev/docs/guides/graphics) inspired this API.

## RGBA images

`image` centers an image in a cell rectangle, scales it to fit with nearest-neighbor sampling and preserves its aspect ratio using two pixels per row. Supply four bytes per pixel in row order (red, green, blue, alpha). Use a `Uint8Array`, a Node `Buffer` or a `Uint8ClampedArray`. Decode image files separately.

```ts
import { Canvas, type RGBAImage } from 'tuirndr';

const flag: RGBAImage = {
  width: 2, height: 2,
  data: new Uint8Array([
    255, 80, 40, 255,   255, 80, 40, 128,
    255, 80, 40, 255,     0,  0,  0,   0,
  ]),
};
const c = new Canvas(20, 8).clear({ bg: '#152237' });
c.image(0, 0, 20, 8, flag);
```

Alpha 0 leaves a pixel untouched. Alpha 255 replaces it. For intermediate values, draw directly over the shader, image or `#RRGGBB` background you want to blend with. If the RGB color is unknown (a blank layer, terminal default or palette color), blending uses black. Two transparent pixels preserve any existing text in that cell. A visible pixel replaces the text glyph.

The [sunset example](examples/sunset.ts) builds a small sailboat once and draws it over the water each frame.

## Canvas

Create a `new Canvas(width, height)` or draw on the one supplied by `run`. All drawing methods return the canvas for chaining. Coordinates round down. Drawing outside the canvas is clipped.

| Method | Effect |
| --- | --- |
| `put(x, y, char, style?)` | Set one cell |
| `text(x, y, text, style?)` | Draw text, starting each new line at x |
| `label(x, y, text, style?, clip?)` | Draw a single line with chart symbols, optionally clipped to a `Rect`. Use `truncate(text, columns)` for an ellipsis |
| `center(y, text, style?)` | Center each line horizontally |
| `fill(x, y, width, height, char?, style?)` | Paint a rectangle, using spaces by default |
| `box(x, y, width, height, style?)` | Outline a rectangle. Set `border` and `title` in the style. Titles fit between the corners with a space on each side and disappear below five columns |
| `bar(x, y, width, value, style?)` | Draw a progress bar. The value is clamped to 0–1 and rounded to the nearest cell. Override `filled` and `empty` in the style |
| `sprite(x, y, rows, style?, transparent?)` | Stamp an array of strings. Spaces are transparent by default. Pass `''` to paint them |
| `line(x1, y1, x2, y2, char, style?)` | Draw a clipped line including both endpoints |
| `shader(x, y, width, height, shade, time?)` | Sample an RGB callback twice per visible cell |
| `image(x, y, width, height, image)` | Fit an RGBA image into a rectangle with transparent margins |
| `blit(source, x, y, transparent = true)` | Copy a canvas. Unstyled spaces are transparent unless the last argument is false |
| `layer(x, y, width, height, draw)` | Draw into a temporary, clipped canvas and composite it over the destination |
| `clear(style?)` | Replace the whole canvas with spaces |
| `snapshot()` | Return cells in row order with `char`, ANSI style `sgr` and `bg` |
| `toString()` | Return plain rows of text for snapshots or tests |

A style accepts `fg`, `bg`, `bold`, `dim`, `underline` and `inverse`. Colors can be `'default'`, any of the 16 ANSI names (`'red'`, `'brightRed'`, etc.), palette indexes 0–255, or `'#RRGGBB'`. RGB fidelity depends on the terminal. ASCII methods replace non-ASCII characters and control bytes with `?`. The `label` method also accepts box drawing, block elements and `·…↑↓←→▲▼●○✕`. It assumes each symbol occupies one terminal cell.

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
npm install C:\path\to\tuirndr-0.2.0.tgz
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

Run `npm ci` to install the development tools. `npm run build` checks the library and emits JavaScript and TypeScript declarations into `dist/`. `npm run typecheck` also checks the examples and tests. `npm test` builds the package and runs Node's test runner. The tarball includes the original TypeScript sources for native builds.
