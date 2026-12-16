import type { Canvas, Color } from 'tuirndr';
import { Game, levels } from './game.ts';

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

function board(c: Canvas, game: Game, midX: number, midY: number, compact: boolean) {
  const w = compact ? 2 : 4;
  const h = compact ? 1 : 2;
  const left = midX - Math.floor(game.width * w / 2);
  const top = midY - Math.floor(game.height * h / 2);
  const { player, crates } = game.position;

  for (let i = 0; i < game.tiles.length; i++) {
    if (game.tiles[i] === ' ') continue;
    const x = left + (i % game.width) * w;
    const y = top + Math.floor(i / game.width) * h;
    const dock = game.docks.has(i);
    if (game.wall(i)) {
      if (compact) c.text(x, y, '##', pen('#708caf', rail));
      else {
        c.text(x, y, '----', pen('#587498', '#415c80'));
        c.text(x, y + 1, '    ', pen(rail, '#304766'));
      }
    } else if (player === i) {
      const color = pen(ink, cyan, true);
      if (compact) c.text(x, y, '@@', color);
      else {
        c.text(x, y, '[oo]', color);
        c.text(x, y + 1, dock ? ' ++ ' : ' ^^ ', pen('#102941', '#2eb8d4', true));
      }
    } else if (crates.includes(i)) {
      const color = pen(ink, dock ? mint : amber, true);
      if (compact) c.text(x, y, dock ? 'OK' : '[]', color);
      else {
        c.text(x, y, dock ? '[OK]' : '[XX]', color);
        c.text(x, y + 1, '====', pen(dock ? '#166451' : '#90521e', dock ? '#39bf8d' : '#e99740'));
      }
    } else if (dock) {
      const color = pen(mint, '#153c3d', true);
      if (compact) c.text(x, y, '++', color);
      else c.sprite(x, y, ['+--+', '+--+'], color, '');
    } else {
      c.fill(x, y, w, h, ' ', pen(rail, floor));
      c.put(x + w / 2, y, '.', pen(rail, floor));
    }
  }
}

function compactView(c: Canvas, game: Game) {
  const x = Math.floor((c.width - 42) / 2);
  const y = Math.floor((c.height - 14) / 2);
  c.text(x, y, 'DOCKSHIFT', pen(cyan, ink, true));
  c.text(x + 13, y, `${two(game.index + 1)}/${two(levels.length)}  ${game.name}`, pen(white));
  board(c, game, x + 11, y + 5, true);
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
  c.center(y + 12, 'Arrows/WASD move   U undo   R reset', pen(muted));
  c.center(y + 13, 'Q quit', pen(muted));
}

export function draw(c: Canvas, game: Game) {
  c.clear({ bg: ink });
  if (c.width < 42 || c.height < 14) {
    c.center(Math.floor(c.height / 2), 'Resize to 42x14 | Q quit', pen(amber));
    return;
  }
  if (c.width < 76 || c.height < 22) return compactView(c, game);

  const x = Math.floor((c.width - 76) / 2);
  const y = Math.floor((c.height - 22) / 2);
  c.text(x, y, ' /// ', pen(ink, cyan, true));
  c.text(x + 6, y, 'DOCKSHIFT', pen(white, ink, true));
  c.text(x + 46, y, 'BAYS', pen(muted));
  levels.forEach((_, i) => {
    const selected = i === game.index;
    const done = i < game.index || (selected && game.solved);
    const color = done ? pen(ink, mint, true) : selected ? pen(ink, cyan, true) : pen(muted, floor);
    c.text(x + 52 + i * 5, y, ` ${two(i + 1)} `, color);
  });

  c.fill(x, y + 2, 50, 18, ' ', pen(rail, panel)).box(x, y + 2, 50, 18, pen(rail, panel));
  c.text(x + 3, y + 2, ` BAY ${two(game.index + 1)}  /  ${game.name.toUpperCase()} `, pen(white, panel, true));
  board(c, game, x + 25, y + 11, false);

  const side = x + 52;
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
    [0, ' WASD / Arrows ', 'Move'], [28, ' U ', 'Undo'], [44, ' R ', 'Reset'], [68, ' Q ', 'Quit'],
  ] as const) {
    c.text(x + offset, y + 21, key, pen(cyan, floor, true));
    c.text(x + offset + key.length + 1, y + 21, label, pen(white));
  }
}
