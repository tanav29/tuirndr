import { test } from 'node:test';
import assert from 'node:assert/strict';
import { art, Canvas, frameAt, lerp, mix, Particles, Renderer, Spring } from 'tuirndr';
import { dockshift } from '../examples/dockshift/app.ts';

test('reusable art inherits backgrounds through nested layers without changing the source', () => {
  const icon = art(['* .'], {
    '*': { fg: 'yellow', bg: 'transparent' },
    '.': { char: ' ', bg: 'transparent' },
  });
  const c = new Canvas(6, 1).fill(0, 0, 3, 1, '-', { bg: 'red' }).fill(3, 0, 3, 1, '=', { bg: 'blue' });
  c.layer(0, 0, 3, 1, a => a.layer(0, 0, 3, 1, b => b.blit(icon, 0, 0))).blit(icon, 3, 0);
  assert.equal(c.toString(), '*- *= ');
  assert.equal(c.snapshot()[0].sgr, '\x1b[0;33;41m');
  assert.equal(c.snapshot()[3].sgr, '\x1b[0;33;44m');
  assert.equal(icon.snapshot()[0].bg, 'transparent');
  c.layer(0, 0, 3, 1, p => p.clear({ bg: 9 }).blit(icon, 0, 0));
  assert.equal(c.snapshot()[0].bg, 9);
});

test('layers clip locally and blits preserve colors, holes and opaque spaces', () => {
  const icon = art(['a b', ' b '], {
    a: { char: '@', fg: 'red' },
    b: { char: ' ', bg: 'blue' },
  });
  const c = new Canvas(5, 2).fill(0, 0, 5, 2, '.');
  c.layer(1, 0, 3, 2, layer => layer.blit(icon, 0, 0).text(2, 1, 'XXX'));
  assert.equal(c.toString(), '.@. .\n.. X.');
  assert.equal(c.snapshot()[1].sgr, '\x1b[0;31m');
  assert.equal(c.snapshot()[3].sgr, '\x1b[0;44m');
  c.blit(icon, -1, 1, false);
  assert.equal(c.toString(), '.@. .\n   X.');
  const overlap = new Canvas(4, 1).text(0, 0, 'ABCD');
  assert.equal(overlap.blit(overlap, 1, 0).toString(), 'AABC');
});

test('lines clip, include endpoints, and work in reverse and steep directions', () => {
  const c = new Canvas(3, 3);
  c.line(2, 2, 0, 0, 'X').line(1, 1000000, 1, -1000000, '|').line(2, 0, 2, 0, '*');
  assert.equal(c.toString(), 'X|*\n | \n |X');
});

test('time and color interpolation clamp at boundaries', () => {
  assert.equal(lerp(1, 5, 2), 5);
  assert.equal(mix('#000000', '#ff8040', 0.5), '#804020');
  assert.equal(mix('#00000a', '#ffffff', -1), '#00000a');
  assert.throws(() => mix('#abc', '#ffffff', 1));
  const a = new Canvas(1, 1), b = new Canvas(1, 1);
  assert.equal(frameAt([a, b], 100, 100), b);
  assert.equal(frameAt([a, b], 200, 100), a);
  assert.equal(frameAt([a, b], 200, 100, false), b);
  assert.throws(() => frameAt([], 20, 100));
});

test('spring motion depends on elapsed time, including after a long frame', () => {
  const spring = new Spring(0).to(10);
  assert.equal(spring.settled, false);
  assert.equal(spring.update(0), 0);
  for (let i = 0; i < 10; i++) spring.update(10);
  assert.ok(spring.value > 0 && spring.value < 10);
  assert.ok(Math.abs(spring.value - new Spring(0).to(10).update(100)) < 1e-12);
  assert.equal(spring.update(60000), 10);
  assert.equal(spring.settled, true);
});

test('retargeting keeps momentum and eventually rests at the exact target', () => {
  const spring = new Spring(0, 2).to(1);
  const before = spring.update(50);
  spring.to(-1);
  assert.equal(spring.value, before);
  assert.ok(spring.update(1) > before);
  for (let i = 0; i < 120; i++) spring.update(16);
  assert.equal(spring.value, -1);
  assert.equal(spring.settled, true);
  assert.throws(() => new Spring(0, 0), RangeError);
  assert.throws(() => spring.to(Infinity), RangeError);
  assert.throws(() => spring.update(-1), RangeError);
});

test('short-lived particles draw and expire', () => {
  const layer = new Particles();
  const c = new Canvas(5, 1).clear({ bg: 'blue' });
  layer.burst(2, 0, 'cyan', 10, 1, 100);
  assert.equal(layer.count, 10);
  layer.draw(c);
  assert.equal(c.toString(), '  *  ');
  assert.equal(c.snapshot()[2].bg, 'blue');
  layer.update(101);
  assert.equal(layer.count, 0);
});

test('animated opening, gameplay, still mode and bay transitions share the same app', () => {
  const app = dockshift();
  const controls = { stop() {}, redraw() {} };
  const press = (name: string) => app.key!({ name, text: '', ctrl: false, shift: false, meta: false }, controls);
  const c = new Canvas(100, 30);
  const r = new Renderer();
  app.draw(c);
  assert.match(c.toString(), /START SHIFT/);
  press('return');
  app.draw(c);
  assert.match(c.toString(), /RECEIVING/);
  r.render(c);
  app.tick!(150, controls);
  app.draw(c);
  assert.ok(r.render(c).length > 0);
  press('m');
  app.draw(c);
  r.render(c);
  app.tick!(1000, controls);
  app.draw(c);
  assert.equal(r.render(c), '');
  press('m');
  for (const key of 'wdddaaassddd') press(key);
  app.draw(c);
  assert.match(c.toString(), /BAY CLEAR/);
  press('return');
  app.draw(c);
  assert.match(c.toString(), /CROSS TRAFFIC/);
});
