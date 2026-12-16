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
