import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Canvas, Renderer, rgb } from 'tuirndr';

test('shaders draw two truecolor pixels per cell and diff through the renderer', () => {
  const c = new Canvas(1, 1);
  const r = new Renderer();
  assert.equal(rgb(2, 0.5, -1), 0xff8000);
  const draw = () => c.shader(0, 0, 1, 1, (_, y) => y ? 0x00010a : rgb(1, 0.5, 0));
  assert.equal(r.render(draw()), '\x1b[0m\x1b[2J\x1b[1;1H\x1b[0;38;2;255;128;0;48;2;0;1;10m\u2580\x1b[0m');
  assert.equal(r.render(draw()), '');
  c.text(0, 0, 'A', { bg: 'transparent' });
  assert.equal(c.snapshot()[0].bg, '#00010a');
  assert.equal(r.render(c), '\x1b[1;1H\x1b[0;48;2;0;1;10mA\x1b[0m');
});

test('only visible pixels are sampled, with unclipped local coordinates and supplied time', () => {
  const calls: number[][] = [];
  const c = new Canvas(4, 2).layer(1, 1, 2, 1, layer => {
    layer.shader(-1.8, -1, 1e6, 1e6, (x, y, t) => {
      calls.push([x, y, t]);
      return 0;
    }, 0.75);
  });
  assert.deepEqual(calls, [[2, 2, 0.75], [2, 3, 0.75], [3, 2, 0.75], [3, 3, 0.75]]);
  assert.equal(c.toString(), '    \n \u2580\u2580 ');
  for (const invalid of [-1, 0x1000000, NaN, 1.3]) {
    assert.throws(() => c.shader(0, 0, 1, 1, () => invalid), RangeError);
  }
  assert.equal(c.put(0, 0, '\u2580').snapshot()[0].char, '?');
});

test('images fit and center before clipping and sample the nearest pixel', () => {
  const image = { width: 2, height: 1, data: new Uint8Array([255, 0, 0, 255, 0, 0, 255, 255]) };
  const c = new Canvas(6, 1).fill(0, 0, 6, 1, '.');
  assert.equal(c.image(0, 0, 6, 1, image).toString(), '.\u2580\u2580\u2580\u2580.');
  assert.deepEqual(c.snapshot().map(cell => cell.bg),
    ['default', '#ff0000', '#ff0000', '#0000ff', '#0000ff', 'default']);
  c.clear().image(-3, 0, 6, 1, image);
  assert.equal(c.snapshot()[0].bg, '#0000ff');
  assert.equal(c.toString(), '\u2580\u2580    ');
  assert.throws(() => c.image(0, 0, 2, 1, { ...image, height: 2 }), RangeError);
  assert.throws(() => c.image(0, 0, 2, 1, { ...image, width: 0 }), RangeError);
});

test('image alpha blends each half against its own shader color and leaves holes', () => {
  const c = new Canvas(3, 1).shader(0, 0, 3, 1, (_, y) => y ? 0xff0000 : 0x0000ff).put(2, 0, 'X');
  const image = { width: 3, height: 2, data: new Uint8ClampedArray([
    0, 255, 0, 128, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 255, 255, 255, 128, 0, 0, 0, 0,
  ]) };
  c.image(0, 0, 3, 1, image);
  const [a, b, hole] = c.snapshot();
  assert.equal(a.sgr, '\x1b[0;38;2;0;128;127;48;2;255;0;0m');
  assert.equal(b.sgr, '\x1b[0;38;2;0;0;255;48;2;255;128;128m');
  assert.equal(hole.char, 'X');
});

test('odd-height images keep transparent half cells when layered and blitted', () => {
  const dot = { width: 1, height: 1, data: new Uint8Array([4, 5, 6, 255]) };
  const layer = new Canvas(1, 2).image(0, 0, 1, 2, dot);
  assert.equal(layer.toString(), '\u2584\n ');
  const c = new Canvas(1, 2).shader(0, 0, 1, 2, (_, y) => y + 1);
  c.blit(layer, 0, 0).image(0, 1, 1, 1, dot);
  const [a, b] = c.snapshot();
  assert.equal(a.sgr, '\x1b[0;38;2;0;0;1;48;2;4;5;6m');
  assert.equal(b.sgr, '\x1b[0;38;2;4;5;6;48;2;0;0;4m');
  assert.equal(new Canvas(1, 1).clear({ bg: 'green' }).image(0, 0, 1, 1, dot).snapshot()[0].bg, 'green');
});
