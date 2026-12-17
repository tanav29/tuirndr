import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blend, Canvas, frameApp, hex, PixelBuffer, Renderer, split, truncate, type Frame } from 'tuirndr';

test('frames accumulate ticks once, track pointer input, and measure draws across resizes', () => {
  const frames: Frame[] = [];
  const app = frameApp({ mouse: true, view(frame) { frames.push(frame); } });
  const controls = { stop() {}, redraw() {} };
  const c = new Canvas(10, 5);
  app.draw(c);
  app.tick!(250, controls);
  app.tick!(250, controls);
  app.draw(c);
  app.mouse!({ x: 3, y: 4, action: 'move', button: 'none', ctrl: false, meta: false, shift: false }, controls);
  app.draw(c);
  app.tick!(500, controls);
  app.draw(new Canvas(20, 3));
  assert.deepEqual(frames.map(f => [f.time, f.delta, f.fps]), [[0,0,0],[500,500,0],[500,0,0],[1000,500,3]]);
  assert.deepEqual(frames[1].pointer, { x: -1, y: -1 });
  assert.deepEqual(frames[3].pointer, { x: 3, y: 4 });
  assert.deepEqual(frames[3].rect, { x: 0, y: 0, columns: 20, rows: 3 });
  assert.equal(frameApp({ view() {} }).mouse, undefined);
});

test('weighted splits preserve offsets and gaps and clip overcommitted tracks', () => {
  const rect = { x: 2, y: 4, columns: 15, rows: 6 };
  const parts = split(rect, 'columns', [3, -1, -2], 1);
  assert.deepEqual(parts.map(p => [p.x, p.columns]), [[2, 3], [6, 3], [10, 7]]);
  assert.ok(parts.every(p => p.y === 4 && p.rows === 6));
  assert.deepEqual(split(rect, 'rows', [4, -1, 5, 1]).map(p => [p.y, p.rows]),
    [[4, 4], [8, 0], [8, 2], [10, 0]]);
  assert.deepEqual(split(rect, 'rows', []), []);
  assert.throws(() => split(rect, 'columns', [1.5]), RangeError);
  assert.throws(() => split(rect, 'columns', [1], -1), RangeError);
});

test('clipped labels opt into chart glyphs without allowing controls or wide characters', () => {
  const clip = { x: 1, y: 0, columns: 4, rows: 1 };
  const c = new Canvas(6, 2).clear({ bg: 'red' });
  c.label(-1, 0, 'ab●│▇▲x', { bg: 'transparent' }, clip).label(0, 1, 'ignored', {}, clip);
  assert.equal(c.toString(), ' ●│▇▲ \n      ');
  assert.equal(c.snapshot()[1].bg, 'red');
  c.label(0, 1, '\x1b\n😃界·…');
  assert.equal(c.toString(), ' ●│▇▲ \n????·…');
  assert.equal(c.text(0, 0, '●').toString()[0], '?');
  assert.equal(truncate('abc', 0), '');
  assert.equal(truncate('abc', 1), '…');
  assert.equal(truncate('abcd', 3), 'ab…');
  assert.equal(truncate('abc', 3), 'abc');
});

test('packed colors, half-cell blending and clipped pixel fills compose at cell offsets', () => {
  const p = new PixelBuffer(3, 2).clear(0xff0000);
  p.dot(-1, 1, 0).dot(3, 0, 0).fill(-1, 1, 2, 2, 0x0000ff).dot(0, 0, 0x0000ff, 0.5);
  assert.equal(p.height, 4);
  assert.equal(p.get(0, 0), 0x800080);
  assert.equal(p.get(2, 0), 0xff0000);
  assert.equal(p.get(0, 3), 0xff0000);
  assert.equal(p.get(3, 0), 0);
  assert.equal(hex(blend(0, 10, 2)), '#00000a');
  assert.throws(() => new PixelBuffer(0, 1), RangeError);
  assert.throws(() => p.clear(-1), RangeError);
  const c = new Canvas(3, 3);
  p.draw(c, 1, 1);
  assert.equal(c.snapshot()[4].pixel, 0x800080);
  assert.equal(c.snapshot()[4].bg, '#0000ff');
  assert.equal(c.toString(), '   \n ▀▀\n ▀▀');
});

test('area charts composite eighth-block edges after clipped fills and reset on clear', () => {
  const p = new PixelBuffer(8, 1);
  const c = new Canvas(8, 1);
  const r = new Renderer();
  const calls: number[] = [];
  p.area({ x: -1, y: 0, columns: 10, rows: 1 }, x => { calls.push(x); return x / 8; }, 0x00ffff);
  p.draw(c);
  assert.deepEqual(calls, [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(c.toString(), '▁▂▃▄▅▆▇█');
  assert.ok(r.render(c));
  p.draw(c);
  assert.equal(r.render(c), '');
  p.clear().draw(c);
  assert.equal(c.toString(), '▀'.repeat(8));
  assert.ok(r.render(c));
});
