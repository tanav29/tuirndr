export const levels = [
  {
    name: 'Receiving',
    par: 12,
    map: [
      '#########',
      '#-------#',
      '#--$--.-#',
      '#-@-#---#',
      '#--$--.-#',
      '#-------#',
      '#########',
    ],
  },
  {
    name: 'Cross traffic',
    par: 18,
    map: [
      '  #######',
      '###--.--#',
      '#-------#',
      '#--$#$--#',
      '#---#---#',
      '##.@---##',
      ' #######',
    ],
  },
  {
    name: 'The channel',
    par: 29,
    map: [
      '###########',
      '#----#----#',
      '#--$-#-#.-#',
      '#-@-----.-#',
      '#--$-#----#',
      '#----######',
      '######',
    ],
  },
  {
    name: 'Stack order',
    par: 37,
    map: [
      '  ######',
      ' ##--..##',
      ' #----.-#',
      '##-$$---#',
      '#-$--####',
      '#----@#',
      '#######',
    ],
  },
  {
    name: 'Last outbound',
    par: 46,
    map: [
      ' #########',
      ' #-------#',
      '##-##-##-##',
      '#--$-$--..#',
      '#-@--#----#',
      '##-$---#.-#',
      ' #---######',
      ' #####',
    ],
  },
];

interface Position {
  player: number;
  crates: readonly number[];
  pushes: number;
}

export const directions: Record<string, readonly [number, number]> = {
  w: [0, -1], a: [-1, 0], s: [0, 1], d: [1, 0],
  up: [0, -1], left: [-1, 0], down: [0, 1], right: [1, 0],
};

export class Game {
  readonly index: number;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly tiles: string;
  readonly docks = new Set<number>();
  #history: Position[] = [];

  constructor(index = 0) {
    this.index = index;
    const { name, map } = levels[index];
    this.name = name;
    this.width = Math.max(...map.map(row => row.length));
    this.height = map.length;
    this.tiles = map.map(row => row.padEnd(this.width)).join('');
    const crates: number[] = [];
    for (let i = 0; i < this.tiles.length; i++) {
      if (this.tiles[i] === '.') this.docks.add(i);
      if (this.tiles[i] === '$') crates.push(i);
    }
    this.#history.push({ player: this.tiles.indexOf('@'), crates, pushes: 0 });
  }

  get position(): Position {
    return this.#history[this.moves];
  }

  get moves(): number {
    return this.#history.length - 1;
  }

  get loaded(): number {
    return this.position.crates.filter(crate => this.docks.has(crate)).length;
  }

  get solved(): boolean {
    return this.loaded === this.docks.size;
  }

  get last(): boolean {
    return this.index === levels.length - 1;
  }

  wall(i: number): boolean {
    return !this.tiles[i] || this.tiles[i] === '#' || this.tiles[i] === ' ';
  }

  get cornered(): boolean {
    return this.position.crates.some(i => !this.docks.has(i) &&
      (this.wall(i - 1) || this.wall(i + 1)) &&
      (this.wall(i - this.width) || this.wall(i + this.width)));
  }

  undo(): void {
    if (this.moves > 0) this.#history.pop();
  }

  reset(): void {
    this.#history.length = 1;
  }

  move(key: string): void {
    if (this.solved || !Object.hasOwn(directions, key)) return;
    const [dx, dy] = directions[key];
    const step = dy * this.width + dx;
    const { player, crates, pushes } = this.position;
    const next = player + step;
    if (this.wall(next)) return;
    const pushing = crates.includes(next);
    if (pushing && (this.wall(next + step) || crates.includes(next + step))) return;
    this.#history.push({
      player: next,
      crates: pushing ? crates.map(i => i === next ? i + step : i) : crates,
      pushes: pushes + Number(pushing),
    });
  }
}
