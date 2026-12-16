import { test } from 'node:test';
import assert from 'node:assert/strict';
import { at, Canvas, cursorTo, Renderer } from 'tuirndr';

test('direct output positions one sanitized line without clearing the terminal', () => {
  assert.equal(at(3, 1, 'A\nB', { fg: 'red', bg: 'brightWhite' }),
    '\x1b[2;4H\x1b[0;31;107mA?B\x1b[0m');
  assert.throws(() => cursorTo(0, -1), RangeError);
});

test('coordinates start at zero and clip without wrapping into other rows', () => {
  const c = new Canvas(5, 3);
  c.put(0, 0, 'A').put(4, 2, 'B').put(5, 0, '!').put(-1, 2, '!');
  c.text(-2, 1, 'abcdefghi').put(3.7, 0.8, 'X');
  assert.equal(c.toString(), 'A  X \ncdefg\n    B');
  assert.throws(() => new Canvas(2.3, 5), RangeError);
  assert.throws(() => new Canvas(1, 0), RangeError);
});

test('fills, boxes and transparent sprite layers clip at canvas boundaries', () => {
  const c = new Canvas(6, 4);
  c.fill(-20, -1, 200, 6, '.').box(0, 0, 6, 4);
  c.sprite(1, 1, [' /\\ ', '/  \\']);
  assert.equal(c.toString(), '+----+\n|./\\.|\n|/..\\|\n+----+');
  c.box(-2, -1, 5, 3);
  assert.equal(c.toString().split('\n')[1], '--+\\.|');
});

test('center handles CRLF and text cannot inject terminal controls', () => {
  const c = new Canvas(7, 3);
  c.center(0, 'abc\r\nx').text(0, 2, '\x1b[2J\t😃é');
  assert.equal(c.toString(), '  abc  \n   x   \n?[2J???');
  assert.ok(!new Renderer().render(c).includes('\x1b[2J\t'));
});

test('foreground, background, attributes and cursor positions use ANSI codes', () => {
  const c = new Canvas(10, 4);
  c.put(4, 2, '@', { fg: 'brightCyan', bg: 'blue', bold: true })
   .put(5, 2, '*', { fg: 0, bg: '#ffee01', underline: true });
  assert.equal(new Renderer().render(c),
    '\x1b[0m\x1b[2J\x1b[3;5H\x1b[0;1;96;44m@\x1b[0;4;38;5;0;48;2;255;238;1m*\x1b[0m');
  for (const fg of [-1, 256, 0.5, '#zzz', '#ffffff;0'] as const) {
    assert.throws(() => c.put(0, 0, 'X', { fg }), RangeError);
  }
});

test('renderer batches runs, skips identical frames and erases removed cells', () => {
  const c = new Canvas(6, 3);
  const renderer = new Renderer();
  c.text(1, 0, 'abc');
  assert.equal(renderer.render(c), '\x1b[0m\x1b[2J\x1b[1;2Habc');
  c.clear().text(1, 0, 'abc');
  assert.equal(renderer.render(c), '');
  c.put(2, 0, 'b', { bg: 13 });
  assert.equal(renderer.render(c), '\x1b[1;3H\x1b[0;48;5;13mb\x1b[0m');
  assert.equal(renderer.render(c.clear()), '\x1b[1;2H   ');
});

test('rows are positioned explicitly and resizing or resetting repaints', () => {
  const renderer = new Renderer();
  const c = new Canvas(2, 2).fill(0, 0, 2, 2, '.');
  const initial = renderer.render(c);
  assert.ok(initial.endsWith('\x1b[1;1H..\x1b[2;1H..'));
  renderer.reset();
  assert.equal(renderer.render(c), initial);
  assert.equal(renderer.render(new Canvas(4, 1)), '\x1b[0m\x1b[2J');
});
