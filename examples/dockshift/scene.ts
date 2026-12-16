import { art, Canvas, frameAt, lerp, mix, Particles, type Palette } from 'tuirndr/scriptc';
import type { Game } from './game.ts';

const cyan = '#60f2ff';
const mint = '#6affbf';
const sky = '#080e21';
const night = '#101a33';
const metal = '#3d5479';
const violet = '#aa99ff';

const botPaint: Palette = {
  '[': { fg: '#285577', bg: cyan }, ']': { fg: '#285577', bg: cyan },
  o: { fg: '#efffff', bg: '#122d4a', bold: true },
  '-': { fg: cyan, bg: '#122d4a' }, '^': { fg: '#11758a', bg: '#2bc3d6' },
  '=': { fg: '#236981', bg: '#36dbe7' }, ':': { fg: '#84f7ff', bg: '#208caa' },
  '_': { fg: '#e2ffff', bg: cyan }, '+': { fg: '#fff5aa', bg: '#209daf' },
};

function robot(big: boolean, blink: boolean) {
  const eyes = blink ? '--' : 'oo';
  return art(big ? ['__++__', '[=' + eyes + '=]', ':=^^=:'] : ['[' + eyes + ']', ':^^:'], botPaint);
}

function cargo(big: boolean, loaded: boolean) {
  const face = loaded ? '#5cedaa' : '#ffbc51';
  const trim = loaded ? '#228e76' : '#c56931';
  const ink = loaded ? '#123f39' : '#693b24';
  const label = loaded ? 'OK' : 'XX';
  return art(big ? ['+----+', '|[' + label + ']|', '+====+'] : ['[' + label + ']', '===='], {
    '+': { fg: ink, bg: trim }, '-': { fg: '#fff1ce', bg: face },
    '|': { fg: ink, bg: trim }, '=': { fg: ink, bg: trim },
    '[': { fg: ink, bg: face }, ']': { fg: ink, bg: face },
    X: { fg: ink, bg: face, bold: true },
    O: { fg: ink, bg: face, bold: true }, K: { fg: ink, bg: face, bold: true },
  });
}

// Store the sprite sheets once. Each frame only needs a clipped blit.
function sheet(big: boolean) {
  const normal = robot(big, false);
  return {
    bot: [normal, normal, normal, normal, normal, normal, normal, robot(big, true)],
    crate: cargo(big, false), full: cargo(big, true),
  };
}
const standard = sheet(false);
const large = sheet(true);

export class Motion {
  time = 0;
  age = 1000;
  enabled = true;
  player = -1;
  crates: readonly number[] = [];
  sparks = new Particles();
  pending = -1;

  tick(ms: number) {
    if (!this.enabled) return;
    this.time += ms;
    this.age += ms;
    this.sparks.update(ms);
  }

  move(game: Game, key: string) {
    const before = game.position;
    game.move(key);
    if (!this.enabled || before === game.position) return;
    this.age = 0;
    this.player = before.player;
    this.crates = before.crates;
    game.position.crates.forEach((p, i) => {
      if (p !== before.crates[i] && game.docks.has(p)) this.pending = p;
    });
  }

  settle() {
    this.age = 1000;
    this.pending = -1;
    this.sparks = new Particles();
  }
}

function space(c: Canvas, time: number) {
  for (let y = 0; y < c.height; y++) {
    c.fill(0, y, c.width, 1, ' ', { bg: mix(sky, '#211e45', y / c.height) });
  }
  for (let i = 1; i <= c.width; i++) {
    const x = (i * 47 + Math.floor(time / (i % 3 === 0 ? 250 : 650))) % c.width;
    const y = (i * 17 + Math.floor(i * i / 7)) % c.height;
    const glint = (Math.sin(i + time / 650) + 1) / 2;
    c.put(x, y, glint > 0.97 ? '+' : '.', { fg: mix(metal, violet, glint), bg: mix(sky, '#211e45', y / c.height) });
  }
  // The planet and its tilted rings extend past the viewport.
  const cx = c.width - 4;
  const cy = c.height - 3;
  c.line(cx - 18, cy + 4, cx + 12, cy - 3, '.', { fg: violet, bg: night });
  for (let j = -5; j <= 5; j++) {
    const span = Math.floor(Math.sqrt(25 - j * j) * 2);
    c.fill(cx - span, cy + j, span * 2 + 1, 1, j % 3 === 0 ? '-' : ' ',
      { fg: '#6a5499', bg: mix('#8c76ce', '#251f52', (j + 5) / 9) });
  }
  c.line(cx - 18, cy + 5, cx + 12, cy - 2, '=', { fg: '#d5afff', bg: '#654e92' });
  const ship = Math.floor(time / 120) % (c.width + 13) - 10;
  c.sprite(ship, 1, ['   __', '~=<__>'], { fg: '#92a8dd', bg: night });
}

const logo = [
  '####   ###   #### #   #  #### #   # ##### ##### #####',
  '#   # #   # #     #  #  #     #   #   #   #       #  ',
  '#   # #   # #     ###    ###  #####   #   ####    #  ',
  '#   # #   # #     #  #      # #   #   #   #       #  ',
  '####   ###   #### #   # ####  #   # ##### #       #  ',
];

const freighter = art([
  '           ____      |',
  '    __ ___/====\\____/|___',
  '  :|==|[XX][XX][XX]|  oo \\__',
  '  :|==|____________|_______/>',
  '     \\==/          \\==/',
], {
  '_': { fg: '#ceddf6', bg: night }, '=': { fg: '#89a2cf', bg: '#354970' },
  '[': { fg: '#904312', bg: '#ef923e' }, ']': { fg: '#904312', bg: '#ef923e' },
  'X': { fg: '#643719', bg: '#ffc051' }, ':': { fg: cyan, bg: '#287b9e' },
  'o': { fg: cyan, bg: '#196283' }, '|': { fg: '#c4d8f5', bg: metal },
  '\\': { fg: '#c4d8f5', bg: metal }, '/': { fg: '#c4d8f5', bg: metal },
  '>': { fg: '#ff8381', bg: night },
});

export function title(c: Canvas, time: number, enabled: boolean, showArrows: boolean) {
  const top = Math.floor((c.height - 21) / 2);
  const middle = Math.floor(c.width / 2);
  space(c, time);
  c.center(top + 1, 'O R B I T A L   /   F R E I G H T', { fg: violet, bg: sky });
  c.fill(middle - 28, top + 3, 58, 6, ' ', { bg: sky });
  for (let row = 0; row < logo.length; row++) {
    for (let col = 0; col < logo[row].length; col++) {
      if (logo[row][col] === '#') c.put(middle - 25 + col, top + 4 + row, ' ', { bg: '#253771' });
    }
  }
  for (let row = 0; row < logo.length; row++) {
    const fg = mix('#e0ffff', cyan, row / 4);
    const bg = mix('#2e9da8', '#20427b', row / 4);
    c.sprite(middle - 26, top + 3 + row, [logo[row]], { fg, bg, bold: true });
  }
  const x = middle - 14 + Math.round(Math.sin(time / 1550) * 4);
  const y = top + 10 + Math.round(Math.sin(time / 600) * 0.7);
  const tail = 4 + Math.floor(time / 90) % 4;
  c.line(x - tail, y + 2, x + 1, y + 2, '=', { fg: cyan, bg: '#183266' });
  c.line(x - tail + 2, y + 3, x + 1, y + 3, '-', { fg: violet, bg: night });
  c.blit(freighter, x, y);
  c.center(top + 17, '  ENTER   /   START SHIFT  ', {
    fg: sky, bg: mix(cyan, mint, (Math.sin(time / 400) + 1) / 2), bold: true,
  });
  const keys = showArrows ? 'WASD / Arrows' : 'WASD';
  c.center(top + 19, keys + (enabled ? '   M Motion off   Q Quit' : '   M Motion on   Q Quit'),
    { fg: '#c0d6fa', bg: sky });
}

export function scene(c: Canvas, game: Game, motion: Motion, big: boolean) {
  space(c, motion.time);
  const w = big ? 6 : 4;
  const h = big ? 3 : 2;
  const sheet = big ? large : standard;
  const left = Math.floor((c.width - game.width * w) / 2);
  const top = Math.floor((c.height - game.height * h) / 2);
  const x = (i: number) => left + (i % game.width) * w;
  const y = (i: number) => top + Math.floor(i / game.width) * h;
  const pulse = (1 + Math.sin(motion.time / 380)) / 2;
  const { player, crates } = game.position;
  const t = 1 - Math.pow(1 - Math.min(1, motion.age / 120), 3);
  const prev = motion.player < 0 ? player : motion.player;
  const px = Math.round(lerp(x(prev), x(player), t));
  const py = Math.round(lerp(y(prev), y(player), t));

  for (let i = 0; i < game.tiles.length; i++) {
    if (game.tiles[i] === ' ') continue;
    const u = x(i), v = y(i);
    if (game.wall(i)) {
      const edge = i % game.width === 0 || i % game.width === game.width - 1;
      const light = (Math.cos(u / 7 - motion.time / 900) + 1) / 2;
      c.fill(u, v, w, h, ' ', { bg: '#2b3e5f' });
      c.text(u, v, big ? '+----+' : '+--+', { fg: mix('#5e779b', '#98bedb', light), bg: metal });
      if (big) c.text(u, v + 1, '|    |', { fg: '#344460', bg: '#495f7e' });
      c.text(u, v + h - 1, edge ? '/'.repeat(w) : '_'.repeat(w),
        { fg: edge ? '#496084' : '#1d2e46', bg: '#2b3e5f' });
      if (i % 5 === 0) c.put(u + 1, v, '=', { fg: cyan, bg: metal, bold: true });
    } else if (game.docks.has(i)) {
      const color = { fg: mix('#34ad8e', mint, pulse), bg: '#123e3b' as const, bold: true };
      c.sprite(u, v, big ? ['+----+', '| >> |', '+----+'] : ['+--+', '>  <'], color, '');
    } else {
      const distance = Math.hypot((u - px) / w, (v - py) / h);
      const bg = mix('#142039', '#185266', 1 - distance / 2.5);
      c.fill(u, v, w, h, ' ', { bg }).put(u + w / 2, v + h / 2, '.', { fg: '#456280', bg });
    }
  }

  if (motion.pending >= 0) {
    const i = motion.pending;
    motion.sparks.burst(x(i) + w / 2, y(i) + h / 2, mint, 14);
    if (game.solved) {
      for (let j = 1; j <= 3; j++) {
        motion.sparks.burst(c.width * j / 4, c.height / 2, j === 2 ? cyan : '#ffba50', 22, 25, 1300);
      }
    }
    motion.pending = -1;
  }
  motion.sparks.draw(c);
  crates.forEach((p, i) => {
    const old = motion.crates[i] ?? p;
    c.blit(game.docks.has(p) ? sheet.full : sheet.crate,
      Math.round(lerp(x(old), x(p), t)), Math.round(lerp(y(old), y(p), t)));
  });
  c.blit(frameAt(sheet.bot, motion.time, 290), px, py);
}
