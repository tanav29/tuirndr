import { blend, frameApp, hex, split, Spring, truncate, type Canvas, type Frame, type Rect } from 'tuirndr';
import { card, chart, heatmap } from './charts.ts';
import { age, commas, HISTORY, stamp, telemetry, TICK, type Telemetry } from './model.ts';
import {
  AMBER,
  BLUE,
  GREEN,
  PANEL,
  RAISED,
  RED,
  TEAL,
  TEXT,
  WHITE,
  bar,
  bare,
  faint,
  hint,
  ink,
  muted,
  surface,
  title,
} from './theme.ts';

function flow(c: Canvas, data: Telemetry) {
  const p = surface(c.width, c.height);
  for (const point of data.busy) {
    const head = 1 + Math.floor(point.at * (c.width - 2));
    const tail = 2 + Math.floor(point.speed * 7);
    for (let back = 0; back <= tail && head - back > 0; back++) {
      p.dot(head - back, 2 + point.line, point.color, back === 0 ? 1 : 0.5 * (1 - back / (tail + 1)) ** 2);
    }
  }
  p.draw(c);
  c.label(2, 0, 'Live requests', title);
  if (c.width > 73) {
    c.label(17, 0, '● served', ink(BLUE))
      .label(27, 0, '● cached', ink(TEAL))
      .label(37, 0, '● slow', ink(AMBER))
      .label(45, 0, '● failed', ink(RED));
  }
  const total = commas(data.served);
  c.label(c.width - total.length - 8, 0, total, title).label(c.width - 8, 0, ' today', faint);
}

function regions(c: Canvas, data: Telemetry) {
  const p = surface(c.width, c.height);
  const places = data.regions.slice(0, c.height - 3);
  places.forEach(({ load }, i) => {
    const color = load.value > 0.8 ? RED : load.value > 0.66 ? AMBER : BLUE;
    bar(p, 8, (2 + i) * 2 + 1, c.width - 24, load.value, color);
  });
  p.draw(c);
  c.label(2, 1, 'Regions', title).label(c.width - 16, 1, 'load · latency', faint);
  places.forEach(({ name, load, ping }, i) => {
    const latency = Math.round(ping + load.value * 14) + ' ms';
    c.label(2, 2 + i, name, ink(TEXT))
      .label(c.width - 14, 2 + i, (Math.round(load.value * 100) + '%').padStart(4), muted)
      .label(c.width - latency.length - 2, 2 + i, latency, faint);
  });
}

function deployments(c: Canvas, data: Telemetry, time: number) {
  const p = surface(c.width, c.height);
  const list = data.deployments.slice(0, c.height - 3);
  const wide = c.width > 100;
  if (wide)
    list.forEach((item, i) => {
      const done = data.progress(item);
      if (done >= 0) bar(p, c.width - 28, (2 + i) * 2 + 1, 16, done, AMBER);
    });
  p.draw(c);
  c.label(2, 1, 'Deployments', title);
  list.forEach((item, i) => {
    const y = i + 2,
      since = data.ticks - item.at;
    if (data.progress(item) >= 0) {
      const breath = 0.35 + 0.65 * (0.5 - 0.5 * Math.cos(time / 220));
      c.label(2, y, '●', ink(blend(PANEL, AMBER, breath))).label(
        4,
        y,
        since < 3 ? 'Queued' : 'Building',
        ink(AMBER),
      );
    } else if (item.failed) c.label(2, y, '✕ Error', ink(RED));
    else c.label(2, y, '● Ready', ink(GREEN));
    const told = age(since);
    c.label(14, y, item.project, ink(TEXT)).label(c.width - told.length - 2, y, told, faint);
    if (c.width >= 56) c.label(27, y, item.branch, ink(BLUE));
    if (c.width >= 66) c.label(47, y, item.commit, faint);
    if (wide) c.label(57, y, truncate(item.message, c.width - 90), muted);
  });
}

const tabs = ['Overview', 'Logs', 'Deployments', 'Firewall'];
const starts = [26, 37, 44, 58];

/** One sample per second from the same rolling history as the chart. */
function history(c: Canvas, data: Telemetry, firewall: boolean) {
  const limit = 1600;
  const perSecond = 1000 / TICK;
  const latest = data.ticks - (data.ticks % perSecond);
  const p = surface(c.width, c.height);
  const count = Math.min(c.height - 5, Math.floor(HISTORY / perSecond));
  const samples = Array.from({ length: count }, (_, i) => {
    const tick = latest - i * perSecond;
    const at = HISTORY - 1 - (data.ticks - tick);
    const rate = Math.round(data.requests.history[at]);
    const blocked = Math.max(0, rate - limit);
    if (firewall && c.width >= 50) {
      bar(p, 36, (4 + i) * 2 + 1, c.width - 38, rate / 2400, blocked ? AMBER : BLUE);
    }
    return { tick, at, rate, blocked };
  });
  p.draw(c);
  c.label(2, 1, firewall ? `Firewall · preview at ${commas(limit)} req/s` : 'Logs · traffic samples', title)
    .label(2, 3, 'Time        Req/s', faint)
    .label(22, 3, firewall ? 'Would block' : 'Cache hits', faint);
  if (!firewall && c.width >= 58) c.label(36, 3, 'p99         Errors', faint);
  samples.forEach(({ tick, at, rate, blocked }, i) => {
    const y = 4 + i;
    c.label(2, y, stamp(tick), muted).label(14, y, commas(rate), ink(BLUE));
    if (firewall) c.label(22, y, commas(blocked), ink(blocked ? AMBER : GREEN));
    else {
      c.label(22, y, commas(data.hits[at]), ink(TEAL));
      if (c.width >= 58) {
        c.label(36, y, commas(data.latency.history[at]) + ' ms', muted).label(
          48,
          y,
          data.errors.history[at].toFixed(2) + '%',
          muted,
        );
      }
    }
  });
}

function header({ canvas: c, time, fps }: Frame, paused: boolean, tab: number) {
  c.label(2, 0, 'tui-web', { bold: true }).label(10, 0, '/ production', bare);
  if (c.width >= 100) {
    tabs.forEach((name, i) =>
      c.label(starts[i], 0, ' ' + name + ' ', i === tab ? ink(WHITE, RAISED, true) : bare),
    );
  }
  const status = paused ? 'Paused' : 'All systems normal';
  const rate = fps > 0 ? fps + ' fps' : '';
  const right = c.width - 2;
  const live = right - status.length - (c.width >= 56 ? 9 : 0);
  if (c.width >= 56) c.label(right - rate.length, 0, rate, hint);
  if (live >= 26)
    c.label(live - 2, 0, Math.floor(time / 600) % 2 ? '●' : '○', { fg: hex(paused ? AMBER : GREEN) }).label(
      live,
      0,
      status,
      bare,
    );
}

function view(frame: Frame, data: Telemetry, scale: Spring, paused: boolean, tab: number) {
  const { canvas: c, rect } = frame;
  const { columns, rows } = rect;
  if (columns < 40 || rows < 21) {
    const message = truncate('Resize to 40x21 or Q to quit', columns);
    c.label((columns - message.length) / 2, Math.floor(rows / 2), message, bare);
    return;
  }
  header(frame, paused, tab);
  c.fill(0, 1, columns, rows - 2, ' ', { bg: '#000000' });
  const action = paused ? 'resume' : 'pause';
  const help =
    (columns >= 72 && tab === 0 ? 'Move the pointer over a chart · ' : '') +
    'tab view · space ' +
    action +
    ' · q quits';
  c.label(2, rows - 1, help, hint);
  if (tab !== 0) {
    c.layer(1, 2, columns - 2, rows - 3, (layer) => {
      if (tab === 2) deployments(layer, data, frame.time);
      else history(layer, data, tab === 3);
    });
    return;
  }
  const side = columns >= 150 ? 58 : 0;
  const list = rows >= 36 ? 9 : rows >= 30 ? 7 : 0;
  const stream = rows >= 34 ? 3 : 0;
  const body = { ...rect, x: 1, columns: columns - 2 };
  const [, top, , band, , middle, , bottom] = split(body, 'rows', [
    2,
    7,
    1,
    stream,
    stream ? 1 : 0,
    -1,
    list ? 1 : 0,
    list,
    1,
  ]);
  function panel(r: Rect, draw: (layer: Canvas) => void) {
    c.layer(r.x, r.y, r.columns, r.rows, draw);
  }
  const shown = columns >= 110 ? 4 : columns >= 60 ? 2 : 1;
  split(top, 'columns', Array(shown).fill(-1), 1).forEach((r, i) =>
    panel(r, (layer) => card(layer, data, data.metrics[i])),
  );
  if (stream) panel(band, (layer) => flow(layer, data));
  const sizes = side ? [-1, side] : [-1];
  const [plot, right] = split(middle, 'columns', sizes, 1);
  const [builds, lower] = split(bottom, 'columns', sizes, 1);
  panel(plot, (layer) => chart(layer, frame, plot, data, scale));
  if (list) panel(builds, (layer) => deployments(layer, data, frame.time));
  if (right) {
    if (list && right.rows >= 11) {
      panel(right, (layer) => heatmap(layer, frame, right, data));
      panel(lower, (layer) => regions(layer, data));
    } else panel(right, (layer) => regions(layer, data));
  }
}

export function dashboard() {
  const data = telemetry();
  const scale = new Spring(2000, 1.8);
  let paused = false;
  let time = 0;
  let tab = 0;
  let tabsVisible = false;
  return frameApp({
    fps: 60,
    mouse({ x, y, button, action }) {
      if (!tabsVisible || y !== 0 || button !== 'left' || action !== 'down') return;
      const next = tabs.findIndex((name, i) => x >= starts[i] && x < starts[i] + name.length + 2);
      if (next >= 0) tab = next;
    },
    key({ name, shift }, app) {
      if (name === 'q' || name === 'escape') app.stop();
      if (name === 'space') paused = !paused;
      if (name === 'tab') tab = (tab + (shift ? -1 : 1) + tabs.length) % tabs.length;
    },
    view(frame) {
      const delta = paused ? 0 : frame.delta;
      time += delta;
      data.advance(delta);
      tabsVisible = frame.rect.columns >= 100 && frame.rect.rows >= 21;
      view({ ...frame, time, delta }, data, scale, paused, tab);
    },
  });
}
