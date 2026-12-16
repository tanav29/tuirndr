import type { Canvas, Color } from 'tuirndr/scriptc';
import { Game, levels } from './game.ts';

import { Motion, scene } from './scene.ts';

const ink = '#09111f';
const panel = '#101d30';
const floor = '#182a41';
const rail = '#354d6b';
const muted = '#95adc8';
const white = '#edf6ff';
const cyan = '#4de6f2';
const amber = '#ffbb54';
const mint = '#63efad';
const coral = '#ff857e';

function pen(fg: Color, bg: Color = ink, bold = false) {
  return { fg, bg, bold };
}

function two(n: number) {
  return String(n).padStart(2, '0');
}

function compactView(c: Canvas, game: Game, showArrows: boolean) {
  const x = Math.floor((c.width - 42) / 2);
  const y = Math.floor((c.height - 14) / 2);
  c.text(x, y, 'DOCKSHIFT', pen(cyan, ink, true));
  c.text(x + 13, y, `${two(game.index + 1)}/${two(levels.length)}  ${game.name}`, pen(white));
  const { player, crates } = game.position;
  for (let i = 0; i < game.tiles.length; i++) {
    if (game.tiles[i] === ' ') continue;
    const u = x + 11 - game.width + (i % game.width) * 2;
    const v = y + 5 - Math.floor(game.height / 2) + Math.floor(i / game.width);
    const dock = game.docks.has(i);
    if (game.wall(i)) c.text(u, v, '##', pen('#708caf', rail));
    else if (player === i) c.text(u, v, '@@', pen(ink, cyan, true));
    else if (crates.includes(i)) c.text(u, v, dock ? 'OK' : '[]', pen(ink, dock ? mint : amber, true));
    else if (dock) c.text(u, v, '++', pen(mint, '#153c3d', true));
    else c.text(u, v, ' .', pen(rail, floor));
  }
  const side = x + 24;
  c.text(side, y + 2, `Moves  ${game.moves}`, pen(white));
  c.text(side, y + 3, `Par    ${levels[game.index].par}`, pen(muted));
  c.text(side, y + 5, '@@ You', pen(cyan));
  c.text(side, y + 6, '[] Crate', pen(amber));
  c.text(side, y + 7, `++ Dock  ${game.loaded}/${game.docks.size}`, pen(mint));
  if (game.solved) {
    c.center(y + 10, game.last ? 'Shift complete! Enter to replay' : 'Bay clear! Enter for next bay', pen(mint));
  } else if (game.cornered) {
    c.center(y + 10, 'Crate stuck in corner! U to undo', pen(coral));
  } else {
    c.center(y + 10, 'Push each crate onto a dock.', pen(white));
  }
  c.center(y + 12, (showArrows ? 'Arrows/' : '') + 'WASD move   U undo   R reset', pen(muted));
  c.center(y + 13, 'Q quit', pen(muted));
}

export function draw(c: Canvas, game: Game, motion: Motion = new Motion(), showArrows = true) {
  c.clear({ bg: ink });
  if (c.width < 42 || c.height < 14) {
    c.center(Math.floor(c.height / 2), 'Resize to 42x14 | Q quit', pen(amber));
    return;
  }
  if (c.width < 76 || c.height < 22) return compactView(c, game, showArrows);

  const big = c.width >= 100 && c.height >= 30;
  const width = big ? 100 : 76;
  const height = big ? 30 : 22;
  const x = Math.floor((c.width - width) / 2);
  const y = Math.floor((c.height - height) / 2);
  const side = x + width - 24;
  const footer = y + height - 1;
  c.text(x, y, ' /// ', pen(ink, cyan, true));
  c.text(x + 6, y, 'DOCKSHIFT', pen(white, ink, true));
  c.text(side - 6, y, 'BAYS', pen(muted));
  levels.forEach((_, i) => {
    const selected = i === game.index;
    const done = i < game.index || (selected && game.solved);
    const color = done ? pen(ink, mint, true) : selected ? pen(ink, cyan, true) : pen(muted, floor);
    c.text(side + i * 5, y, ` ${two(i + 1)} `, color);
  });

  c.text(x + 18, y, ' /  ORBITAL FREIGHT', pen(muted));
  c.box(x, y + 2, width - 26, height - 4, pen(rail, panel));
  c.text(x + 3, y + 2, ` BAY ${two(game.index + 1)}  /  ${game.name.toUpperCase()} `, pen(white, panel, true));
  c.layer(x + 1, y + 3, width - 28, height - 6, part => scene(part, game, motion, big));
  if (big) {
    c.layer(side, y + 21, 24, 7, part => {
      part.clear({ bg: panel });
      part.text(1, 1, 'THRUSTER TELEMETRY', pen(muted, panel));
      for (let i = 0; i < 22; i++) {
        const size = 1 + Math.floor(1.5 + 1.5 * Math.sin(i * 0.67 + motion.time / 300));
        part.line(i + 1, 5, i + 1, 6 - size, '|', pen(cyan, panel));
      }
    });
  }
  c.text(side, y + 2, 'CARGO DOCKED', pen(mint, ink, true));
  c.text(side + 19, y + 2, `${game.loaded} / ${game.docks.size}`, pen(white));
  const segment = Math.floor(24 / game.docks.size);
  for (let i = 0; i < game.docks.size; i++) {
    const full = i < game.loaded;
    c.fill(side + i * segment, y + 4, segment - 1, 1, full ? '/' : ' ', pen('#299571', full ? mint : floor));
  }
  for (const [i, label, value] of [
    [6, 'Moves', game.moves], [7, 'Pushes', game.position.pushes], [8, 'Par', levels[game.index].par],
  ] as const) {
    c.text(side, y + i, label, pen(muted));
    c.text(side + 24 - String(value).length, y + i, String(value), pen(white, ink, true));
  }

  c.fill(side, y + 10, 24, 1, '-', pen(rail));
  c.text(side, y + 12, '[oo]', pen(ink, cyan, true)).text(side + 6, y + 12, 'You', pen(white));
  c.text(side, y + 13, '[XX]', pen(ink, amber, true)).text(side + 6, y + 13, 'Crate', pen(white));
  c.text(side, y + 14, '+--+', pen(mint, '#153c3d', true)).text(side + 6, y + 14, 'Dock', pen(white));
  c.text(side, y + 15, '[OK]', pen(ink, mint, true)).text(side + 6, y + 15, 'Docked crate', pen(white));

  if (game.solved) {
    c.text(side, y + 18, game.last ? 'SHIFT COMPLETE!' : 'BAY CLEAR!', pen(mint, ink, true));
    c.text(side, y + 19, game.last ? 'Enter to play again' : 'Enter for next bay', pen(white));
  } else if (game.cornered) {
    c.text(side, y + 18, 'Crate stuck in a corner', pen(coral, ink, true));
    c.text(side, y + 19, 'Press U to undo.', pen(white));
  } else {
    c.text(side, y + 18, 'Push every crate onto', pen(muted));
    c.text(side, y + 19, 'a green dock.', pen(muted));
  }

  for (const [offset, key, label] of [
    [0, showArrows ? ' WASD / Arrows ' : ' WASD ', 'Move'], [28, ' U ', 'Undo'], [44, ' R ', 'Reset'],
    [57, ' M ', motion.enabled ? 'Motion' : 'Still'], [width - 8, ' Q ', 'Quit'],
  ] as const) {
    c.text(x + offset, footer, key, pen(cyan, floor, true));
    c.text(x + offset + key.length + 1, footer, label, pen(white));
  }
}
