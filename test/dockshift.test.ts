import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Canvas } from 'tuirndr';
import { Game, levels } from '../examples/dockshift/game.ts';
import { draw } from '../examples/dockshift/view.ts';

const solutions = [
  'wdddaaassddd',
  'ddwwwaasswwddsssaa',
  'wwdsasdddddsdwaaaassawawddddd',
  'awwwawddasssawawddasssaawddsdwwwawdsd',
  'ddwdddaawwdddssaaaasaawddddddsaasaasawwawddddd',
];

test('every bay can be completed at par, undone and reset', () => {
  assert.equal(solutions.length, levels.length);
  for (const [index, solution] of solutions.entries()) {
    const g = new Game(index);
    const start = g.position;
    assert.equal(g.solved, false);
    for (const key of solution) g.move(key);
    assert.equal(g.solved, true, g.name);
    assert.equal(g.moves, levels[index].par);
    g.move('a');
    assert.equal(g.moves, solution.length);
    g.undo();
    assert.equal(g.solved, false);
    g.reset();
    assert.equal(g.moves, 0);
    assert.deepEqual(g.position, start);
  }
});

test('walls, invalid keys, stacked crates and corner pushes', () => {
  const g = new Game();
  g.move('left');
  g.move('left');
  g.move('constructor');
  assert.equal(g.moves, 1);
  g.reset();
  for (const key of 'wdddd') g.move(key);
  assert.equal(g.cornered, false);
  g.move('d');
  assert.equal(g.position.pushes, 4);
  g.move('s');
  g.move('d');
  g.move('w');
  assert.equal(g.cornered, true);
  g.undo();
  assert.equal(g.cornered, false);

  const stacked = new Game(3);
  for (const key of 'awaaw') stacked.move(key);
  assert.equal(stacked.moves, 5);
  assert.equal(stacked.position.pushes, 1);
  stacked.move('d');
  assert.equal(stacked.moves, 5);
});

test('both layouts display the board and completion prompt', () => {
  for (const [width, height] of [[76, 22], [42, 14]]) {
    const c = new Canvas(width, height);
    const g = new Game(4);
    draw(c, g);
    assert.match(c.toString(), /DOCKSHIFT/);
    assert.match(c.toString(), /Last outbound/i);
    assert.match(c.toString(), /Quit/i);
    for (const key of solutions[4]) g.move(key);
    draw(c, g);
    assert.match(c.toString(), /shift complete/i);
    assert.match(c.toString(), /enter/i);
  }
  const tiny = new Canvas(30, 10);
  draw(tiny, new Game());
  assert.match(tiny.toString(), /Resize to 42x14/);
});
