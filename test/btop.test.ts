import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Canvas, Renderer, type Controls, type MouseEvent } from 'tuirndr';
import { btop } from '../examples/btop/app.ts';
import {
  clockText,
  formatBytes,
  formatDuration,
  formatRate,
  HISTORY,
  type CpuInfo,
  type DiskRow,
  type MemoryInfo,
  type Monitor,
  type NetInfo,
  type ProcessRow,
  type SystemInfo,
} from '../examples/btop/collect.ts';
import { layoutMonitor, processScroll, sortProcesses, type Layout } from '../examples/btop/view.ts';

const GIB = 1024 ** 3;

const CPU_ORDER = ['node', 'msedge', 'firefox', 'code', 'docker', 'postgres', 'sshd', 'steam'];
const MEM_ORDER = ['node', 'msedge', 'code', 'firefox', 'docker', 'postgres', 'steam', 'sshd'];
const PID_ORDER = ['postgres', 'sshd', 'msedge', 'code', 'steam', 'node', 'firefox', 'docker'];
const NAME_ORDER = ['code', 'docker', 'firefox', 'msedge', 'node', 'postgres', 'sshd', 'steam'];

function wave(fn: (index: number) => number): Float32Array {
  const history = new Float32Array(HISTORY);
  for (let i = 0; i < HISTORY; i++) history[i] = fn(i);
  return history;
}

interface FakeMonitor extends Monitor {
  readonly advanced: number;
  readonly disposed: boolean;
  cpuReady: boolean;
  processesReady: boolean;
}

interface FakeOptions {
  /** Processes have not been sampled yet. */
  pending?: boolean;
  /** Sampling finished but reported no processes. */
  empty?: boolean;
  /** Bare machine: no cores, disks, cache or network. */
  bare?: boolean;
}

function fakeMonitor(options: FakeOptions = {}): FakeMonitor {
  const cores = options.bare
    ? []
    : [0.54, 0.68, 0.69, 0.53, 0.79, 0.36, 0.86, 0.17, 0.87, 0.26, 0.83, 0.75, 0.61, 0.62, 0.45, 0.74];
  const cpu: CpuInfo = {
    usage: 0.47,
    cores: cores.slice(),
    model: 'Example CPU',
    speedGHz: 4.2,
    history: wave(i => 0.48 + 0.22 * Math.sin(i / 11) + 0.1 * Math.sin(i / 4.3)),
  };
  const memory: MemoryInfo = {
    total: 32 * GIB,
    used: 17.6 * GIB,
    cache: options.bare ? 0 : 6.4 * GIB,
    free: 8 * GIB,
    available: 14.4 * GIB,
    swapTotal: options.bare ? 0 : 8 * GIB,
    swapUsed: options.bare ? 0 : 1.2 * GIB,
    history: wave(i => 0.55 + 0.05 * Math.sin(i / 20)),
  };
  const network: NetInfo = {
    available: !options.bare,
    rx: options.bare ? 0 : 3_400_000,
    tx: options.bare ? 0 : 420_000,
    totalRx: options.bare ? 0 : 1.2e9,
    totalTx: options.bare ? 0 : 0.2e9,
    iface: options.bare ? '' : 'Wi-Fi',
    rxHistory: options.bare ? new Float32Array(HISTORY) : wave(i => 2_400_000 + 1_600_000 * Math.sin(i / 17) ** 2),
    txHistory: options.bare ? new Float32Array(HISTORY) : wave(i => 320_000 + 200_000 * Math.sin(i / 9 + 1) ** 2),
  };
  const disks: DiskRow[] = options.bare
    ? []
    : [
        { name: 'C:', total: 512e9, used: 322e9, free: 190e9 },
        { name: '/home', total: 1e12, used: 640e9, free: 360e9 },
      ];
  const processes: ProcessRow[] = options.pending || options.empty
    ? []
    : [
        { pid: 4210, name: 'node', cpu: 68.4, mem: 6.1, memBytes: 2.1e9 },
        { pid: 903, name: 'msedge', cpu: 44.2, mem: 4.4, memBytes: 1.5e9 },
        { pid: 1337, name: 'code', cpu: 22.6, mem: 3.5, memBytes: 1.2e9 },
        { pid: 88, name: 'postgres', cpu: 5.1, mem: 1.5, memBytes: 0.5e9 },
        { pid: 5150, name: 'firefox', cpu: 31.9, mem: 2.9, memBytes: 1.0e9 },
        { pid: 2718, name: 'steam', cpu: 0.4, mem: 0.9, memBytes: 0.3e9 },
        { pid: 612, name: 'sshd', cpu: 1.2, mem: 0.2, memBytes: 0.06e9 },
        { pid: 8000, name: 'docker', cpu: 12.3, mem: 1.9, memBytes: 0.65e9 },
      ];
  const system: SystemInfo = {
    hostname: 'nebula',
    os: 'Windows_NT 10.0.26100',
    arch: 'x64',
    model: 'Example CPU',
    cores: 16,
    speedGHz: 4.2,
    uptime: 128394,
    load: [0, 0, 0],
    processes: 248,
  };
  let advanced = 0;
  let disposed = false;
  let cpuReady = !options.pending;
  let processesReady = !options.pending;
  const phase = 0.35;
  const sample = (history: Float32Array, back: number): number => {
    const at = Math.max(0, HISTORY - 2 + phase - back);
    const index = Math.min(HISTORY - 2, Math.floor(at));
    const from = history[index] ?? 0;
    const to = history[index + 1] ?? from;
    return from + (to - from) * (at - index);
  };
  return {
    cpu,
    memory,
    network,
    disks,
    processes,
    system,
    sample,
    get advanced() { return advanced; },
    get disposed() { return disposed; },
    get cpuReady() { return cpuReady; },
    set cpuReady(value: boolean) { cpuReady = value; },
    get processesReady() { return processesReady; },
    set processesReady(value: boolean) { processesReady = value; },
    get phase() { return phase; },
    advance(delta: number) { advanced += delta; },
    dispose() { disposed = true; },
  };
}

function fixture(options: FakeOptions = {}) {
  const monitor = fakeMonitor(options);
  const app = btop(monitor);
  let stopped = false;
  const controls: Controls = { redraw() {}, stop() { stopped = true; } };
  return {
    app,
    monitor,
    controls,
    draw(columns = 120, rows = 36) {
      const canvas = new Canvas(columns, rows);
      app.draw(canvas);
      return canvas;
    },
    text(columns = 120, rows = 36) {
      return this.draw(columns, rows).toString();
    },
    key(name: string, shift = false) {
      app.key!({ name, text: '', ctrl: false, shift, meta: false }, controls);
    },
    mouse(
      x: number,
      y: number,
      button: MouseEvent['button'] = 'none',
      action: MouseEvent['action'] = 'move',
    ) {
      app.mouse!({ x, y, button, action, ctrl: false, shift: false, meta: false }, controls);
    },
    tick(ms: number) {
      app.tick!(ms, controls);
    },
    get stopped() { return stopped; },
  };
}

function lines(text: string): string[] {
  return text.split('\n');
}

/** Interior rows of the process table (header excluded) for a given terminal size. */
function processBody(text: string, columns = 120, rows = 36): string[] {
  const rect = layoutMonitor(columns, rows).processes;
  if (!rect) return [];
  return lines(text)
    .slice(rect.y + 2, rect.y + rect.rows - 1)
    .map(line => line.slice(rect.x + 1, rect.x + rect.columns - 1));
}

function processNames(text: string, columns = 120, rows = 36): string[] {
  return processBody(text, columns, rows)
    .map(row => /^\s*[▌ ]?\s*\d+\s+(\S+)/.exec(row)?.[1])
    .filter((name): name is string => name !== undefined);
}

function selectedRow(text: string, columns = 120, rows = 36): string {
  const row = processBody(text, columns, rows).find(line => line.startsWith('▌'));
  assert.ok(row, 'expected a highlighted process row');
  return row;
}

test('wide monitor paints every panel, chart, theme detail and readout', () => {
  const app = fixture();
  const canvas = app.draw(120, 36);
  const text = canvas.toString();
  for (const label of [
    'btop·x', 'system monitor', 'CPU', 'MEMORY', 'NETWORK', 'SYSTEM', 'PROCESSES · 8',
    'PROCESS', 'CPU%▼', 'MEM%', 'Used', 'Cache', 'Free', 'Wi-Fi', '▼ 3.2 MB/s', '▲ 410 KB/s',
    '16T · 4.2 GHz', 'nebula', 'Windows_NT 10.0.26100 · x64', '1d 11h 39m', '248 processes',
    '16 threads @ 4.2 GHz', 'Example CPU', 'Swap', 'Net', 'free 177 GB', 'Q', 'quit', 'sort CPU',
  ]) {
    assert.ok(text.includes(label), label);
  }
  assert.match(text, /▌ +4210 node/);
  assert.match(selectedRow(text), /68% +6% +2\.0 GB/);
  assert.match(text, /[▁-█]/);
  assert.doesNotMatch(text, /NaN|undefined|Infinity|\?/);
  assert.ok(lines(text).every(line => line.length === 120));
  const ansi = new Renderer().render(canvas);
  assert.match(ansi, /\x1b\[[0-9;]*38;2;/);
  assert.match(ansi, /\x1b\[[0-9;]*48;2;/);
});

test('compact layouts drop panels by size and tiny terminals show resize guidance', () => {
  const app = fixture();
  const narrow = app.text(60, 22);
  for (const label of ['CPU', 'MEMORY', 'NETWORK', 'PROCESSES · 8', 'used', 'cache']) {
    assert.ok(narrow.includes(label), label);
  }
  assert.ok(!narrow.includes('SYSTEM'));
  assert.ok(lines(narrow).every(line => line.length === 60));

  const medium = app.text(80, 24);
  for (const label of ['CPU', 'MEMORY', 'NETWORK', 'PROCESSES · 8', 'free']) {
    assert.ok(medium.includes(label), label);
  }
  assert.ok(!medium.includes('SYSTEM'));
  assert.ok(lines(medium).every(line => line.length === 80));

  const wide = app.text(96, 26);
  assert.ok(wide.includes('SYSTEM') && wide.includes('Host'));
  assert.ok(lines(wide).every(line => line.length === 96));

  for (const [w, h] of [[59, 22], [60, 21], [40, 12], [120, 8]] as const) {
    const tiny = app.text(w, h);
    assert.ok(tiny.includes('btop·x needs 60 x 22'), `${w}x${h}`);
    assert.ok(lines(tiny).every(line => line.length === w), `${w}x${h}`);
  }
  assert.ok(app.text(7, 3).length > 0);

  for (const [w, h] of [[61, 23], [79, 23], [95, 25], [100, 30], [110, 34], [160, 45], [220, 60]] as const) {
    const text = app.text(w, h);
    assert.ok(text.includes('PROCESSES · 8'), `${w}x${h}`);
    assert.ok(lines(text).every(line => line.length === w), `${w}x${h}`);
    assert.doesNotMatch(text, /NaN|undefined|Infinity|\?/, `${w}x${h}`);
  }
});

test('hovering the CPU chart reveals the historical value and leaving hides it', () => {
  const app = fixture();
  app.mouse(30, 4);
  const hovered = app.text();
  assert.match(hovered, / \d+% · -\d+s /);
  assert.ok(hovered.includes('│'));
  app.mouse(5, 4);
  assert.doesNotMatch(app.text(), /% · -\d+s /);
  app.mouse(60, 4);
  assert.match(app.text(), / \d+% · -\d+s /);
  app.mouse(70, 4);
  assert.doesNotMatch(app.text(), /% · -\d+s /);
});

test('pausing freezes sampling and the clock chip while animation keeps running', () => {
  const app = fixture();
  app.tick(100);
  app.draw();
  assert.equal(app.monitor.advanced, 100);
  assert.ok(!app.text().includes('PAUSED'));
  assert.ok(app.text().includes('pause'));

  app.key('space');
  app.tick(400);
  const paused = app.text();
  assert.equal(app.monitor.advanced, 100, 'paused monitor must not advance');
  assert.ok(lines(paused)[0]?.includes(' PAUSED '));
  assert.ok(paused.includes('resume'));
  assert.doesNotMatch(paused, /NaN|undefined|\?/);

  app.key('space');
  app.tick(50);
  const resumed = app.text();
  assert.equal(app.monitor.advanced, 150);
  assert.ok(!resumed.includes('PAUSED'));
  assert.ok(resumed.includes('pause'));
});

test('themes cycle through all five palettes with animated transitions', () => {
  const app = fixture();
  const seen: string[] = [];
  const names = ['Neon', 'Sunset', 'Ocean', 'Matrix', 'Candy'];
  const header = () => lines(app.text())[0] ?? '';
  seen.push(names.find(name => header().includes(name)) ?? 'missing');
  for (let i = 0; i < 5; i++) {
    app.key('tab');
    // Halfway through the blend the palette is mixed and the name is still the old one.
    app.tick(150);
    app.draw();
    app.tick(450);
    const text = app.text();
    seen.push(names.find(name => (lines(text)[0] ?? '').includes(name)) ?? 'missing');
    assert.doesNotMatch(text, /NaN|undefined|\?/);
  }
  assert.deepEqual(seen, [...names, 'Neon']);
  app.key('tab', true);
  app.tick(500);
  assert.ok(header().includes('Candy'), 'shift+tab should step backwards');
  app.key('t');
  app.tick(500);
  assert.ok(header().includes('Neon'), 't should step forwards again');
});

test('sort keys reorder processes, mark the active column and reset selection', () => {
  const app = fixture();
  app.key('down');
  app.key('down');
  assert.match(selectedRow(app.text()), /firefox/);

  const orders: [string, string, string[]][] = [
    ['c', 'sort CPU', CPU_ORDER],
    ['m', 'sort MEM', MEM_ORDER],
    ['p', 'sort PID', PID_ORDER],
    ['n', 'sort NAME', NAME_ORDER],
  ];
  for (const [key, footer, order] of orders) {
    app.key(key);
    const text = app.text();
    assert.ok(text.includes(footer), footer);
    assert.deepEqual(processNames(text), order, footer);
    assert.match(selectedRow(text), new RegExp(` ${order[0]} `), 'selection resets to the first row');
  }
  app.key('p');
  const pidText = app.text();
  assert.ok(pidText.includes('PID▲'));
  assert.ok(!pidText.includes('CPU%▼'));
  assert.ok(pidText.includes('CPU%'));
  app.key('m');
  const memText = app.text();
  assert.ok(memText.includes('MEM%▼') && !memText.includes('PID▲'));
  app.key('n');
  const nameText = app.text();
  assert.ok(nameText.includes('PROCESS ▲') && nameText.includes('MEM%'));
  assert.match(selectedRow(nameText), / 1337 code /);
});

test('keyboard selection scrolls the process list inside narrow terminals', () => {
  const app = fixture();
  app.text(60, 22);
  for (let i = 0; i < 4; i++) app.key('down');
  const text = app.text(60, 22);
  assert.deepEqual(processNames(text, 60, 22), ['code', 'docker']);
  const [first, second] = processBody(text, 60, 22);
  assert.ok(first?.startsWith(' ') && first.includes(' 1337 code '), first);
  assert.ok(second?.startsWith('▌') && second.includes(' 8000 docker '), second);
  assert.match(selectedRow(text, 60, 22), / 8000 docker /);
  assert.doesNotMatch(text, /NaN|undefined|\?/);
  app.key('up');
  assert.match(selectedRow(app.text(60, 22), 60, 22), / 1337 code /);
  // A page holds two visible rows in a 60x22 terminal.
  app.key('pageup');
  assert.match(selectedRow(app.text(60, 22), 60, 22), / 903 msedge /);
  app.key('pageup');
  assert.match(selectedRow(app.text(60, 22), 60, 22), / 4210 node /);
  app.key('pagedown');
  assert.match(selectedRow(app.text(60, 22), 60, 22), / 5150 firefox /);
  app.key('pagedown');
  assert.match(selectedRow(app.text(60, 22), 60, 22), / 8000 docker /);
  app.key('pagedown');
  assert.match(selectedRow(app.text(60, 22), 60, 22), / 612 sshd /);
  app.key('pagedown');
  assert.match(selectedRow(app.text(60, 22), 60, 22), / 2718 steam /);
  // Sorting resets the selection and scroll position before the terminal grows.
  app.key('c');
  app.text(120, 36);
  app.key('down');
  assert.match(selectedRow(app.text(120, 36)), / 903 msedge /);
});

test('mouse clicks and wheel scroll the process table and ignore outside areas', () => {
  const app = fixture();
  app.text();
  // Row 3 of the table body (first row is at y = 21 on a 120x36 screen).
  app.mouse(50, 24, 'left', 'down');
  assert.match(selectedRow(app.text()), / 1337 code /);
  app.mouse(50, 24, 'wheelDown', 'down');
  assert.match(selectedRow(app.text()), / 88 postgres /);
  app.mouse(50, 24, 'wheelDown', 'down');
  assert.match(selectedRow(app.text()), / 2718 steam /);
  app.mouse(50, 24, 'wheelUp', 'down');
  assert.match(selectedRow(app.text()), / 88 postgres /);
  // Header, outside columns and other panels are inert.
  app.mouse(50, 20, 'left', 'down');
  app.mouse(5, 24, 'left', 'down');
  app.mouse(5, 24, 'wheelDown', 'down');
  app.mouse(50, 3, 'left', 'down');
  assert.match(selectedRow(app.text()), / 88 postgres /);
  // First body row.
  app.mouse(40, 21, 'left', 'down');
  assert.match(selectedRow(app.text()), / 4210 node /);
});

test('quit keys stop the app and dispose the monitor', () => {
  const escape = fixture();
  escape.key('escape');
  assert.ok(escape.stopped && escape.monitor.disposed);
  const quit = fixture();
  quit.key('q');
  assert.ok(quit.stopped && quit.monitor.disposed);
});

test('pending, empty and bare monitors render informative placeholders', () => {
  const pending = fixture({ pending: true });
  const before = pending.text();
  assert.ok(before.includes('PROCESSES · 0'));
  assert.match(before, /sampling processes\.{1,3}/);
  assert.doesNotMatch(before, /NaN|undefined|\?/);
  pending.tick(350);
  const later = pending.text();
  assert.ok(later.includes('sampling processes'));
  assert.notEqual(
    /processes(\.+)/.exec(before)?.[1],
    /processes(\.+)/.exec(later)?.[1],
  );
  for (const [w, h] of [[120, 36], [80, 24], [60, 22]] as const) {
    const empty = fixture({ empty: true });
    const text = empty.text(w, h);
    assert.ok(text.includes('No processes reported'), `${w}x${h}`);
    assert.doesNotMatch(text, /NaN|undefined|\?/, `${w}x${h}`);
  }
  for (const [w, h] of [[120, 36], [80, 24], [60, 22]] as const) {
    const bare = fixture({ bare: true });
    const text = bare.text(w, h);
    assert.ok(text.includes('▼ 0 B/s') && text.includes('▲ 0 B/s'), `${w}x${h}`);
    assert.ok(!text.includes('Wi-Fi'));
    assert.doesNotMatch(text, /NaN|undefined|Infinity|\?/, `${w}x${h}`);
    assert.ok(lines(text).every(line => line.length === w), `${w}x${h}`);
  }
});

test('process sorting and scroll helpers keep deterministic order and bounds', () => {
  const monitor = fakeMonitor();
  const rows = monitor.processes;
  assert.deepEqual(sortProcesses(rows, 'cpu', true).map(row => row.name), CPU_ORDER);
  // Before CPU deltas exist, CPU sort falls back to memory order.
  assert.deepEqual(sortProcesses(rows, 'cpu', false).map(row => row.name), MEM_ORDER);
  assert.deepEqual(sortProcesses(rows, 'mem', true).map(row => row.name), MEM_ORDER);
  assert.deepEqual(sortProcesses(rows, 'pid', true).map(row => row.name), PID_ORDER);
  assert.deepEqual(sortProcesses(rows, 'name', true).map(row => row.name), NAME_ORDER);
  assert.notEqual(sortProcesses(rows, 'cpu', true), rows, 'sorting copies the list');

  assert.equal(processScroll(5, 20, 0, 0), 0);
  assert.equal(processScroll(5, 20, 4, 0), 0);
  assert.equal(processScroll(5, 20, 5, 0), 1);
  assert.equal(processScroll(5, 20, 19, 0), 15);
  assert.equal(processScroll(5, 20, 2, 10), 2);
  assert.equal(processScroll(5, 20, 18, 0), 14);
  assert.equal(processScroll(5, 3, 2, 9), 0);
  assert.equal(processScroll(5, 0, 0, 4), 0);
  assert.equal(processScroll(0, 8, 7, 0), 7);
});

test('responsive layout modes partition the screen without overlaps', () => {
  assert.equal(layoutMonitor(59, 30).mode, 'tiny');
  assert.equal(layoutMonitor(100, 21).mode, 'tiny');
  assert.equal(layoutMonitor(60, 22).mode, 'narrow');
  assert.equal(layoutMonitor(79, 40).mode, 'narrow');
  assert.equal(layoutMonitor(80, 24).mode, 'medium');
  assert.equal(layoutMonitor(95, 40).mode, 'medium');
  assert.equal(layoutMonitor(96, 26).mode, 'wide');

  const sizes: [number, number][] = [[60, 22], [75, 23], [80, 24], [90, 30], [96, 26], [120, 36], [200, 55]];
  for (const [columns, rows] of sizes) {
    const layout = layoutMonitor(columns, rows);
    const panels = [layout.cpu, layout.memory, layout.network, layout.disks, layout.processes]
      .filter((rect): rect is NonNullable<Layout['cpu']> => rect !== undefined);
    assert.ok(layout.mode !== 'tiny' && panels.length >= 4, `${columns}x${rows}`);
    for (const rect of panels) {
      assert.ok(rect.x >= 0 && rect.y >= 1, `${columns}x${rows} origin`);
      assert.ok(rect.x + rect.columns <= columns, `${columns}x${rows} width`);
      assert.ok(rect.y + rect.rows <= rows - 1, `${columns}x${rows} height`);
      assert.ok(rect.columns >= 4 && rect.rows >= 3, `${columns}x${rows} minimum`);
    }
    for (let i = 0; i < panels.length; i++) {
      for (let j = i + 1; j < panels.length; j++) {
        const a = panels[i]!;
        const b = panels[j]!;
        const overlap =
          a.x < b.x + b.columns && b.x < a.x + a.columns &&
          a.y < b.y + b.rows && b.y < a.y + a.rows;
        assert.equal(overlap, false, `${columns}x${rows} overlap ${i}/${j}`);
      }
    }
  }
});

test('collector formatting helpers produce compact human values', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(-10), '0 B');
  assert.equal(formatBytes(Number.NaN), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(3400000), '3.2 MB');
  assert.equal(formatBytes(32 * GIB), '32.0 GB');
  assert.equal(formatBytes(190 * GIB), '190 GB');
  assert.equal(formatBytes(190 * GIB, 2), '190 GB');
  assert.equal(formatBytes(3 * 1024 ** 4), '3.0 TB');
  assert.equal(formatRate(3400000), '3.2 MB/s');
  assert.equal(formatRate(420000), '410 KB/s');
  assert.equal(formatRate(0), '0 B/s');
  assert.equal(formatDuration(0), '0s');
  assert.equal(formatDuration(59), '59s');
  assert.equal(formatDuration(60), '1m 0s');
  assert.equal(formatDuration(3661), '1h 1m 1s');
  assert.equal(formatDuration(90061), '1d 1h 1m');
  assert.equal(formatDuration(-5), '0s');
  assert.equal(clockText(new Date(2024, 0, 1, 9, 5, 7)), '09:05:07');
  assert.equal(clockText(new Date(2024, 0, 1, 23, 59, 0)), '23:59:00');
});
