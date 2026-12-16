import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ascii, at, Canvas, cursorTo, Renderer } from 'tuirndr';

test('direct output positions one sanitized line without clearing the terminal', () => {
  assert.equal(at(3, 1, 'A\nB', { fg: 'red', bg: 'brightWhite' }),
    '\x1b[2;4H\x1b[0;31;107mA?B\x1b[0m');
  assert.throws(() => cursorTo(0, -1), RangeError);
});

test('direct transparent output resets text attributes without resetting the active background', () => {
  assert.equal(at(0, 0, 'a\nb', { bg: 'transparent', fg: 'cyan', bold: true }),
    '\x1b[1;1H\x1b[22;24;27;39;1;36ma?b\x1b[22;24;27;39m');
});

test('transparent text inherits each background, replacing old characters and foreground styles', () => {
  const c = new Canvas(4, 1).clear({ bg: 'blue', bold: true, fg: 'yellow' })
    .put(1, 0, '!', { bg: 0 }).put(2, 0, '!', { bg: '#ab020f' })
    .text(-1, 0, '.A B', { fg: 'red', bg: 'transparent' }).put(3, 0, 'C', { fg: 'green' });
  const r = new Renderer();
  assert.equal(r.render(c),
    '\x1b[0m\x1b[2J\x1b[1;1H\x1b[0;31;44mA\x1b[0;31;48;5;0m \x1b[0;31;48;2;171;2;15mB\x1b[0;32mC\x1b[0m');
  c.put(0, 0, 'A', { fg: 'red', bg: 'blue' });
  assert.equal(r.render(c), '');
  c.put(0, 0, 'A', { fg: 'red', bg: 'default' });
  assert.equal(r.render(c), '\x1b[1;1H\x1b[0;31mA\x1b[0m');
});

test('transparent fills, sprite spaces and clears preserve only the intended cells', () => {
  const c = new Canvas(4, 1).clear({ bg: 'red' }).fill(2, 0, 2, 1, '.', { bg: 'blue' });
  c.fill(-1, 0, 5, 1, '#', { bg: 'transparent' }).sprite(0, 0, ['X Y '], { bg: 'transparent' });
  assert.equal(c.toString(), 'X#Y#');
  c.clear({ bg: 'transparent' });
  assert.equal(c.toString(), '    ');
  assert.deepEqual(c.snapshot().map(cell => cell.bg), ['red', 'red', 'blue', 'blue']);
});

test('titled panels use ASCII presets and custom edges without overwriting the interior', () => {
  const c = new Canvas(9, 3).clear({ bg: 'blue' }).put(4, 1, 'X', { bg: 'red' })
    .box(0, 0, 9, 3, { border: 'rounded', title: 'Tasks', bg: 'transparent' });
  assert.equal(c.toString(), '/ Tasks \\\n|   X   |\n\\-------/');
  assert.equal(c.snapshot()[2].bg, 'blue');
  assert.equal(c.snapshot()[13].bg, 'red');
  c.box(0, 0, 9, 3, { border: { ...ascii.borders.double, vertical: '!' }, title: 'A\nB😃CDE' });
  assert.equal(c.toString(), '+ A?B?C +\n!   X   !\n+=======+');
  assert.equal(new Canvas(2, 2).box(0, 0, 2, 2, { title: 'abc' }).toString(), '++\n++');
});

test('bars clamp and round the value before clipping, with customizable ASCII characters', () => {
  const c = new Canvas(5, 4).bar(0, 0, 5, -1).bar(0, 1, 5, 0.5)
    .bar(0, 2, 5, 2).bar(-2, 3, 8, 0.5, { filled: '=', empty: '.' });
  assert.equal(c.toString(), '-----\n###--\n#####\n==...');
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
