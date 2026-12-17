import { blend, type Canvas, type Frame, type PixelBuffer, type Rect, type Spring } from 'tuirndr';
import {
  around,
  BUCKETS,
  commas,
  DAYS,
  HISTORY,
  NOW,
  stamp,
  two,
  type Metric,
  type Telemetry,
} from './model.ts';
import {
  BLUE,
  GREEN,
  GRID,
  MUTED,
  RAISED,
  RED,
  TEAL,
  WHITE,
  digits,
  faint,
  ink,
  muted,
  surface,
  title,
} from './theme.ts';

export function card(c: Canvas, data: Telemetry, item: Metric) {
  const p = surface(c.width, c.height);
  const left = digits(p, 2, 6, item.value, WHITE) + 6;
  const width = c.width - left - 1;
  if (width >= 8) {
    const values = Array.from({ length: width }, (_, x) =>
      data.sample(item.history, (width - 1 - x) * Math.min(1, (HISTORY - 2) / (width - 1))),
    );
    let low = Infinity,
      high = -Infinity;
    for (const v of values) {
      low = Math.min(low, v);
      high = Math.max(high, v);
    }
    const range = Math.max(0.0001, high - low);
    p.area(
      { x: left, y: 2, columns: width, rows: c.height - 2 },
      (x) => 0.2 + (0.6 * (values[x] - low)) / range,
      item.color,
      0.45,
      Math.min(10, width >> 2),
    );
  }
  p.draw(c);
  const now = around(item.history, 0);
  const before = around(item.history, 48);
  const change = before ? ((now - before) / before) * 100 : 0;
  const delta = `${change >= 0 ? '▲' : '▼'} ${Math.abs(change).toFixed(1)}%`;
  const x = c.width - delta.length - 2;
  c.label(2, 1, item.name, muted);
  if (3 + item.name.length + item.unit.length < x) c.label(3 + item.name.length, 1, item.unit, faint);
  const rising = change >= 0;
  c.label(x, 1, delta, ink(rising === item.up ? GREEN : RED));
}

function glow(
  p: PixelBuffer,
  plot: Rect,
  x: number,
  y: number,
  radius: number,
  color: number,
  strength: number,
) {
  const bottom = Math.min(2 * (plot.y + plot.rows), y + radius);
  const right = Math.min(plot.x + plot.columns, x + radius);
  for (let py = Math.max(2 * plot.y, Math.floor(y - radius)); py < bottom; py++) {
    for (let px = Math.max(plot.x, Math.floor(x - radius)); px < right; px++) {
      const share = 1 - Math.hypot(px - x, py + 0.5 - y) / radius;
      if (share > 0) p.dot(px, py, color, strength * share * share);
    }
  }
}

function tooltip(c: Canvas, x: number, y: number, time: string, total: number, hits: number) {
  const label = ink(MUTED, RAISED);
  const value = ink(WHITE, RAISED, true);
  c.fill(x, y, 24, 4, ' ', value)
    .label(x + 2, y, time, label)
    .label(x + 2, y + 1, '●', ink(BLUE, RAISED))
    .label(x + 4, y + 1, 'Requests', label)
    .label(x + 16, y + 1, commas(total).padStart(6), value)
    .label(x + 2, y + 2, '●', ink(TEAL, RAISED))
    .label(x + 4, y + 2, 'Cache hits', label)
    .label(x + 16, y + 2, commas(hits).padStart(6), value)
    .label(x + 4, y + 3, 'Hit rate', label)
    .label(x + 16, y + 3, (((hits / total) * 100).toFixed(1) + '%').padStart(6), value);
}

export function chart(c: Canvas, frame: Frame, rect: Rect, data: Telemetry, scale: Spring) {
  const p = surface(c.width, c.height);
  const plot = { x: 8, y: 3, columns: c.width - 10, rows: c.height - 6 };
  const { x: left, y: top, columns: width, rows: height } = plot;
  const right = left + width - 1;
  // On very wide terminals stretch the same history across the available columns.
  const step = Math.min(1, (HISTORY - 2) / (width - 1));
  const back = (x: number) => (right - x) * step;
  const requests = (x: number) => data.sample(data.requests.history, back(x));
  const hits = (x: number) => data.sample(data.hits, back(x));
  let most = 0;
  for (let x = left; x <= right; x++) most = Math.max(most, requests(x));
  const peak = scale.to(Math.ceil((most * 1.1) / 400) * 400).update(frame.delta);
  const level = (v: number) => 2 * (top + height * (1 - Math.min(1, v / peak)));
  p.area(plot, (x) => requests(left + x) / peak, BLUE, 0.38);
  p.area(plot, (x) => hits(left + x) / peak, TEAL, 0.34);

  const pointer = frame.pointer;
  const x =
    pointer.x < 0
      ? left + Math.round((width - 1) * (0.5 + 0.32 * Math.sin(frame.time / 2600)))
      : pointer.x - rect.x;
  const y = pointer.y - rect.y;
  const inspect = pointer.x < 0 || (x >= left && x <= right && y >= top && y < top + height);
  glow(p, plot, right, level(requests(right)), 4 + 2 * Math.sin(frame.time / 300), BLUE, 0.8);
  if (inspect) {
    glow(p, plot, x, level(requests(x)), 4, WHITE, 0.45);
    glow(p, plot, x, level(hits(x)), 4, WHITE, 0.45);
  }
  p.draw(c);
  c.label(2, 1, 'Edge requests', title).label(17, 1, 'per second', faint);
  const legend = c.width - 27;
  if (legend > 30) {
    c.label(legend, 1, '●', ink(BLUE))
      .label(legend + 2, 1, 'Requests', muted)
      .label(legend + 13, 1, '●', ink(TEAL))
      .label(legend + 15, 1, 'Cache hits', muted);
  }
  const lines = Math.min(4, height);
  for (let n = 0; n < lines; n++) {
    const label = ((peak * (1 - n / lines)) / 1000).toFixed(1) + 'k';
    c.label(left - label.length - 1, top + Math.floor((height * n) / lines), label, faint);
  }
  const latest = data.ticks - 1;
  for (let tick = latest - (latest % 40); tick >= latest - back(left); tick -= 40) {
    const col = Math.round(right - (latest - tick) / step);
    if (col - 4 >= left && col + 3 <= right) c.label(col - 4, c.height - 2, stamp(tick), faint);
  }
  function mark(col: number, row: number, symbol: string, color: number) {
    c.label(col, row, symbol, ink(color, p.get(col, row * 2)));
  }
  mark(right, Math.floor(level(requests(right)) / 2), '●', WHITE);
  if (!inspect) return;
  const total = requests(x),
    answered = hits(x);
  const upper = Math.floor(level(total) / 2);
  for (let row = top; row < top + height; row++) mark(x, row, '│', 0x6f6f8c);
  mark(x, upper, '●', WHITE);
  mark(x, Math.floor(level(answered) / 2), '●', WHITE);
  const time = stamp(latest - back(x));
  if (height >= 5 && (right - x >= 26 || x - left >= 26)) {
    const tipX = right - x >= 26 ? x + 3 : x - 26;
    tooltip(c, tipX, Math.max(top, Math.min(top + height - 4, upper - 5)), time, total, answered);
  } else if (pointer.x >= 0) {
    c.fill(1, c.height - 2, c.width - 2, 1, ' ', muted).label(
      2,
      c.height - 2,
      time + '  ' + commas(total) + ' req/s  ' + ((answered / total) * 100).toFixed(1) + '% hits',
      muted,
    );
  }
}

function warmth(value: number) {
  return value < 0.7
    ? blend(0x10202e, BLUE, value / 0.7)
    : blend(BLUE, 0xe6f2ff, ((value - 0.7) / 0.3) * 0.7);
}

export function heatmap(c: Canvas, frame: Frame, rect: Rect, data: Telemetry) {
  const p = surface(c.width, c.height);
  const days = Math.min(DAYS.length, Math.floor((c.height - 5) / 2));
  const first = DAYS.length - days;
  let note = '';
  const px = frame.pointer.x - rect.x,
    py = frame.pointer.y - rect.y;
  for (let day = first; day < DAYS.length; day++) {
    for (let bucket = 0; bucket < BUCKETS; bucket++) {
      const x = 7 + bucket * 4,
        y = 3 + (day - first) * 2;
      const today = day === DAYS.length - 1;
      if (today && bucket > NOW) {
        p.fill(x, y * 2, 3, 3, GRID);
        continue;
      }
      const value = data.heat[day * BUCKETS + bucket];
      let color = warmth(value);
      if (today && bucket === NOW) color = blend(color, WHITE, 0.3 + 0.3 * Math.sin(frame.time / 300));
      if (px >= x && px < x + 3 && py >= y && py < y + 2) {
        note = DAYS[day] + ' ' + two(bucket * 2) + ':00 · ' + (value * 9.6).toFixed(1) + 'M';
        color = blend(color, WHITE, 0.45);
      }
      p.fill(x, y * 2, 3, 3, color);
    }
  }
  if (!note) for (let i = 0; i < 5; i++) p.fill(c.width - 22 + i * 3, 2, 2, 2, warmth(i / 4));
  p.draw(c);
  c.label(2, 1, 'Requests by hour', title);
  if (note) c.label(c.width - note.length - 2, 1, note, muted);
  else c.label(c.width - 27, 1, 'less', faint).label(c.width - 6, 1, 'more', faint);
  for (let row = 0; row < days; row++) c.label(2, 3 + row * 2, DAYS[first + row], faint);
  for (let i = 0; i < BUCKETS; i += 3) c.label(7 + i * 4, 3 + days * 2, two(i * 2), faint);
}
