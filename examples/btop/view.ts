import { hex, type Canvas, type Rect } from 'tuirndr';
import {
  clockText,
  formatBytes,
  formatDuration,
  formatRate,
  HISTORY,
  SAMPLE_MS,
  type DiskRow,
  type Monitor,
  type ProcessRow,
} from './collect.ts';
import {
  areaChart,
  chip,
  donut,
  gradientBar,
  panel,
  pixelDigits,
  segmentBar,
  truncateText,
  type AreaSeries,
} from './paint.ts';
import { loadColor, mixColor, rampAt, tint, type Theme } from './theme.ts';

export type SortKey = 'cpu' | 'mem' | 'pid' | 'name';

export interface ViewState {
  theme: Theme;
  /** Animation clock in milliseconds; keeps running while data is paused. */
  time: number;
  paused: boolean;
  sort: SortKey;
  selected: number;
  scroll: number;
  /** Chart ceiling for network rates, in bytes per second. */
  netPeak: number;
  fps: number;
  pointer: { x: number; y: number };
  now: Date;
}

export type LayoutMode = 'wide' | 'medium' | 'narrow' | 'tiny';

export interface Layout {
  mode: LayoutMode;
  content: Rect;
  cpu?: Rect;
  memory?: Rect;
  network?: Rect;
  disks?: Rect;
  processes?: Rect;
}

function clampRect(x: number, y: number, columns: number, rows: number): Rect {
  return { x, y, columns: Math.max(0, columns), rows: Math.max(0, rows) };
}

/** Responsive dashboard geometry for the current terminal size. */
export function layoutMonitor(columns: number, rows: number): Layout {
  const content: Rect = { x: 0, y: 1, columns, rows: Math.max(0, rows - 2) };
  if (columns < 60 || rows < 22) return { mode: 'tiny', content };

  if (columns >= 96 && rows >= 26) {
    const topH = Math.max(14, Math.min(22, Math.round(content.rows * 0.5)));
    const bottomH = content.rows - topH - 1;
    const cpuW = Math.round((columns - 1) * 0.57);
    const sideW = columns - 1 - cpuW;
    const sideX = cpuW + 1;
    const memH = Math.max(7, Math.min(11, Math.floor(topH * 0.54)));
    const netH = topH - memH - 1;
    const bottomY = content.y + topH + 1;
    const diskW = Math.max(30, Math.min(46, Math.round((columns - 1) * 0.3)));
    return {
      mode: 'wide',
      content,
      cpu: clampRect(0, content.y, cpuW, topH),
      memory: clampRect(sideX, content.y, sideW, memH),
      network: clampRect(sideX, content.y + memH + 1, sideW, netH),
      disks: clampRect(0, bottomY, diskW, bottomH),
      processes: clampRect(diskW + 1, bottomY, columns - 1 - diskW, bottomH),
    };
  }

  if (columns >= 80 && rows >= 24) {
    const cpuH = Math.max(9, Math.min(12, Math.round(content.rows * 0.4)));
    const midH = rows >= 28 ? 7 : 5;
    const memW = Math.floor((columns - 1) / 2);
    const netW = columns - 1 - memW;
    const procY = content.y + cpuH + 1 + midH + 1;
    const procH = content.y + content.rows - procY;
    return {
      mode: 'medium',
      content,
      cpu: clampRect(0, content.y, columns, cpuH),
      memory: clampRect(0, content.y + cpuH + 1, memW, midH),
      network: clampRect(memW + 1, content.y + cpuH + 1, netW, midH),
      processes: clampRect(0, procY, columns, procH),
    };
  }

  if (columns >= 60 && rows >= 22) {
    const cpuH = Math.max(8, Math.min(11, Math.round(content.rows * 0.4)));
    const midH = 5;
    const memW = Math.floor((columns - 1) / 2);
    const netW = columns - 1 - memW;
    const procY = content.y + cpuH + 1 + midH + 1;
    const procH = content.y + content.rows - procY;
    return {
      mode: 'narrow',
      content,
      cpu: clampRect(0, content.y, columns, cpuH),
      memory: clampRect(0, content.y + cpuH + 1, memW, midH),
      network: clampRect(memW + 1, content.y + cpuH + 1, netW, midH),
      processes: clampRect(0, procY, columns, procH),
    };
  }

  return { mode: 'tiny', content };
}

function drawCpu(c: Canvas, rect: Rect, data: Monitor, s: ViewState): void {
  const theme = s.theme;
  const cpu = data.cpu;
  const inner = panel(c, rect, 'CPU', theme, s.time, 0);
  if (inner.columns < 12 || inner.rows < 3) return;

  const topH = Math.max(4, Math.min(inner.rows, Math.round(inner.rows * 0.5)));
  const leftW = Math.min(18, inner.columns);
  const chartW = inner.columns - leftW - 1;
  const chartX = inner.x + leftW + 1;

  const percent = Math.round(cpu.usage * 100);
  const text = percent >= 100 ? '100' : `${percent}%`;
  const digitY = inner.y + Math.floor((topH - 4) / 2);
  pixelDigits(c, inner.x, digitY, 4, text, theme, 0, s.time, cpu.usage > 0.85 ? 1 : 0);
  if (topH >= 7 && leftW >= 12) {
    const speed = cpu.speedGHz > 0 ? `${cpu.speedGHz.toFixed(1)} GHz` : '';
    const detail = truncateText(`${cpu.cores.length}T${speed ? ' · ' + speed : ' threads'}`, leftW - 1);
    c.label(inner.x, inner.y + topH - 2, detail, tint(theme.faint));
  }

  if (chartW >= 8) {
    const chartRect: Rect = { x: chartX, y: inner.y, columns: chartW, rows: topH };
    const perColumn = (HISTORY - 2) / Math.max(1, chartW - 1);
    const sampleAt = (col: number) => data.sample(cpu.history, (chartW - 1 - col) * perColumn);
    const heightPx = topH * 2;
    const latest = Math.max(0, Math.min(1, data.sample(cpu.history, 0)));
    const glowY = Math.min(heightPx - 0.5, Math.max(0.5, heightPx - latest * heightPx));
    areaChart(
      c,
      chartRect,
      theme,
      [
        {
          sample: sampleAt,
          colorAt: level => mixColor(rampAt(theme, 0.04 + level * 0.84), 0xffffff, 0.03 + level * 0.08),
          opacity: 0.52,
        },
      ],
      {
        glows: [
          {
            x: chartW - 1.5,
            y: glowY,
            radius: 4 + 1.5 * Math.sin(s.time / 300),
            color: rampAt(theme, 0.9),
            strength: 0.55 + 0.25 * Math.sin(s.time / 260),
          },
          { x: chartW - 1.5, y: glowY, radius: 1.6, color: 0xffffff, strength: 0.85 },
        ],
      },
    );

    const pointer = s.pointer;
    if (
      pointer.x >= chartRect.x &&
      pointer.x < chartRect.x + chartW &&
      pointer.y >= chartRect.y &&
      pointer.y < chartRect.y + topH
    ) {
      const col = pointer.x - chartRect.x;
      const back = (chartW - 1 - col) * perColumn;
      const value = Math.max(0, Math.min(1, data.sample(cpu.history, back)));
      const line = mixColor(theme.panel, theme.text, 0.4);
      for (let row = chartRect.y; row < chartRect.y + topH; row++) {
        c.label(pointer.x, row, '│', tint(line));
      }
      const markerRow = chartRect.y + Math.min(topH - 1, Math.max(0, Math.floor((1 - value) * topH)));
      c.label(pointer.x, markerRow, '●', tint(0xffffff, true));
      const seconds = Math.round((back * SAMPLE_MS) / 1000);
      const readout = ` ${Math.round(value * 100)}% · ${seconds <= 0 ? 'now' : `-${seconds}s`} `;
      const fitsRight = pointer.x + 2 + readout.length <= chartRect.x + chartW;
      const chipX = fitsRight
        ? pointer.x + 2
        : Math.max(chartRect.x, Math.min(chartRect.x + chartW - readout.length, pointer.x - readout.length - 1));
      const chipBg = mixColor(theme.panel, theme.ramp[0] ?? theme.text, 0.34);
      c.fill(chipX, chartRect.y, readout.length, 1, ' ', { bg: hex(chipBg) });
      c.label(chipX, chartRect.y, readout, { fg: hex(theme.text), bg: hex(chipBg), bold: true });
    }
  }

  const gap = inner.rows >= 10 ? 1 : 0;
  const coresY = inner.y + topH + gap;
  const gridRows = inner.y + inner.rows - coresY;
  if (gridRows < 1 || !cpu.cores.length) return;
  const perRow = Math.max(1, Math.min(5, Math.floor(inner.columns / 17)));
  const cellW = Math.floor(inner.columns / perRow);
  const capacity = perRow * gridRows;
  const overflow = cpu.cores.length > capacity;
  const shown = overflow ? Math.max(0, capacity - 1) : cpu.cores.length;
  const indexDigits = cpu.cores.length > 9 ? 2 : 1;
  const labelW = indexDigits + 1;
  for (let i = 0; i < shown; i++) {
    const usage = cpu.cores[i] ?? 0;
    const cx = inner.x + (i % perRow) * cellW;
    const cy = coresY + Math.floor(i / perRow);
    c.label(cx, cy, 'C' + String(i).padStart(indexDigits, '0'), tint(theme.faint));
    const barX = cx + labelW + 1;
    const barW = Math.max(2, cellW - labelW - 7);
    gradientBar(c, barX, cy, barW, usage, theme, i, s.time);
    const pct = `${Math.round(usage * 100)}%`.padStart(4);
    const pctColor = mixColor(rampAt(theme, i * 0.13 + 0.08, true), 0xffffff, 0.15);
    c.label(cx + cellW - 5, cy, pct, tint(pctColor));
  }
  if (overflow && shown < capacity) {
    const cx = inner.x + (shown % perRow) * cellW;
    const cy = coresY + Math.floor(shown / perRow);
    c.label(cx, cy, truncateText(`+${cpu.cores.length - shown} cores`, cellW - 1), tint(theme.muted));
  }
}

function drawMemory(c: Canvas, rect: Rect, data: Monitor, s: ViewState): void {
  const theme = s.theme;
  const mem = data.memory;
  const inner = panel(c, rect, 'MEMORY', theme, s.time, 2);
  if (inner.columns < 12 || inner.rows < 2) return;
  const share = mem.total > 0 ? Math.max(0, Math.min(1, mem.used / mem.total)) : 0;
  const cacheShare = mem.total > 0 ? Math.max(0, Math.min(1, mem.cache / mem.total)) : 0;
  const usedColor = (t: number) => mixColor(rampAt(theme, 0.08 + t * 0.68, true), 0xffffff, 0.08);
  const segments = [
    { share, color: usedColor },
    ...(cacheShare > 0.001
      ? [{ share: cacheShare, color: (t: number) => mixColor(mixColor(theme.panel, theme.cache, 0.38), theme.cache, t) }]
      : []),
  ];

  if (inner.rows < 5 || inner.columns < 34) {
    const pct = `${Math.round(share * 100)}%`;
    const line = truncateText(`Used ${formatBytes(mem.used)} / ${formatBytes(mem.total)}`, inner.columns - pct.length - 1);
    c.label(inner.x, inner.y, line, tint(theme.text, true));
    c.label(inner.x + inner.columns - pct.length, inner.y, pct, tint(loadColor(theme, share), true));
    if (inner.rows >= 2) segmentBar(c, inner.x, inner.y + 1, inner.columns, segments, theme);
    if (inner.rows >= 3) {
      const y = inner.y + 2;
      const limit = inner.x + inner.columns;
      let x = inner.x;
      const compact = (bytes: number) => {
        const text = formatBytes(bytes, 1).replace(' ', '');
        return text.replace(/(\d)\.0([A-Z])/, '$1$2');
      };
      const parts: { value: string; label: string; color: number }[] = [
        { value: compact(mem.used), label: 'used', color: rampAt(theme, 0.32, true) },
      ];
      if (cacheShare > 0.001) parts.push({ value: compact(mem.cache), label: 'cache', color: theme.cache });
      parts.push({
        value: compact(mem.free),
        label: 'free',
        color: mixColor(theme.panel, theme.border, 0.95),
      });
      for (let index = 0; index < parts.length; index++) {
        const part = parts[index];
        if (!part) continue;
        const separator = index > 0 ? 3 : 0;
        const token = `${part.value} ${part.label}`;
        if (x + separator + token.length > limit) break;
        if (index > 0) c.label(x, y, ' · ', tint(theme.faint));
        x += separator;
        c.label(x, y, part.value, tint(part.color, true));
        x += part.value.length + 1;
        c.label(x, y, part.label, tint(theme.muted));
        x += part.label.length;
      }
    }
    return;
  }

  const donutW = Math.max(6, Math.min(12, inner.rows * 2, inner.columns - 18));
  const cacheArc = Math.min(Math.max(0, 1 - share), cacheShare);
  donut(c, inner.x, inner.y, donutW, inner.rows, theme, share, cacheArc, s.time);
  const pctText = `${Math.round(share * 100)}%`;
  const pctX = inner.x + Math.floor((donutW - pctText.length) / 2);
  const pctY = inner.y + Math.floor(inner.rows / 2);
  c.label(pctX, pctY, pctText, tint(mixColor(theme.text, rampAt(theme, 0.45), 0.25), true));

  const infoX = inner.x + donutW + 2;
  const infoW = inner.x + inner.columns - infoX;
  if (infoW < 10) return;
  c.label(infoX, inner.y, truncateText(`${formatBytes(mem.used)} / ${formatBytes(mem.total)}`, infoW), tint(theme.text, true));
  if (inner.rows >= 2) segmentBar(c, infoX, inner.y + 1, infoW, segments, theme);

  const freeShare = mem.total > 0 ? mem.free / mem.total : 0;
  const entries = [
    {
      label: 'Used',
      value: `${formatBytes(mem.used)}  ${Math.round(share * 100)}%`,
      color: rampAt(theme, 0.35, true),
    },
    ...(cacheArc > 0.001
      ? [{ label: 'Cache', value: `${formatBytes(mem.cache)}  ${Math.round(cacheShare * 100)}%`, color: theme.cache }]
      : []),
    {
      label: 'Free',
      value: `${formatBytes(mem.free)}  ${Math.round(freeShare * 100)}%`,
      color: mixColor(theme.panel, theme.border, 0.95),
    },
  ];
  let row = 2;
  for (const entry of entries) {
    if (row >= inner.rows) break;
    c.label(infoX, inner.y + row, '●', tint(entry.color));
    c.label(infoX + 2, inner.y + row, entry.label, tint(theme.muted));
    const value = truncateText(entry.value, Math.max(0, infoW - 2));
    if (value.length <= infoW - 9) c.label(infoX + infoW - value.length, inner.y + row, value, tint(theme.text));
    row++;
  }
  const sparkTop = inner.y + row;
  const sparkRows = inner.y + inner.rows - sparkTop;
  if (sparkRows >= 1 && infoW >= 10) {
    const perColumn = (HISTORY - 2) / Math.max(1, infoW - 1);
    areaChart(
      c,
      { x: infoX, y: sparkTop, columns: infoW, rows: sparkRows },
      theme,
      [
        {
          sample: col => data.sample(mem.history, (infoW - 1 - col) * perColumn),
          colorAt: level => mixColor(mixColor(theme.panel, theme.ramp[2] ?? theme.cache, 0.42), theme.ramp[2] ?? theme.cache, level),
          opacity: 0.5,
        },
      ],
      { grid: false },
    );
  }
}

function drawNetwork(c: Canvas, rect: Rect, data: Monitor, s: ViewState): void {
  const theme = s.theme;
  const net = data.network;
  const inner = panel(c, rect, 'NETWORK', theme, s.time, 1);
  if (inner.columns < 12 || inner.rows < 2) return;

  let x = inner.x;
  const down = `▼ ${formatRate(net.rx)}`;
  const up = `▲ ${formatRate(net.tx)}`;
  c.label(x, inner.y, down, tint(theme.down, true));
  x += down.length + 2;
  if (x < inner.x + inner.columns) c.label(x, inner.y, up, tint(theme.up, true));
  x += up.length + 2;
  const right = inner.x + inner.columns;
  const label = net.iface ? truncateText(net.iface, Math.max(0, right - x - 1)) : '';
  if (label && right - x >= label.length + 2) c.label(right - label.length, inner.y, label, tint(theme.faint));

  const chartRect: Rect = { x: inner.x, y: inner.y + 1, columns: inner.columns, rows: inner.rows - 1 };
  if (chartRect.rows < 1 || chartRect.columns < 6) return;
  const w = chartRect.columns;
  const h = chartRect.rows;
  const perColumn = (HISTORY - 2) / Math.max(1, w - 1);
  const scale = Math.max(1024, s.netPeak);
  const rx = (col: number) => data.sample(net.rxHistory, (w - 1 - col) * perColumn) / scale;
  const tx = (col: number) => data.sample(net.txHistory, (w - 1 - col) * perColumn) / scale;
  const rxSeries: AreaSeries = {
    sample: rx,
    colorAt: level => mixColor(mixColor(theme.panel, theme.down, 0.42), mixColor(theme.down, 0xffffff, 0.22), level),
    opacity: 0.5,
  };
  const txSeries: AreaSeries = {
    sample: tx,
    colorAt: level => mixColor(mixColor(theme.panel, theme.up, 0.42), mixColor(theme.up, 0xffffff, 0.22), level),
    opacity: 0.5,
  };
  let rxPeak = 0;
  let txPeak = 0;
  for (let col = 0; col < w; col++) {
    rxPeak = Math.max(rxPeak, rx(col));
    txPeak = Math.max(txPeak, tx(col));
  }
  const series = rxPeak >= txPeak ? [rxSeries, txSeries] : [txSeries, rxSeries];
  const heightPx = h * 2;
  const yFor = (value: number) => Math.min(heightPx - 0.5, Math.max(0.5, heightPx - Math.min(1, value) * heightPx));
  areaChart(c, chartRect, theme, series, {
    glows: [
      { x: w - 1.5, y: yFor(rx(w - 1)), radius: 3.5 + Math.sin(s.time / 320) * 0.8, color: theme.down, strength: 0.55 },
      { x: w - 1.5, y: yFor(tx(w - 1)), radius: 3.5 + Math.sin(s.time / 320) * 0.8, color: theme.up, strength: 0.55 },
    ],
  });
}

export function sortProcesses(rows: readonly ProcessRow[], sort: SortKey, cpuReady: boolean): ProcessRow[] {
  const list = rows.slice();
  if (sort === 'cpu') {
    if (cpuReady) list.sort((a, b) => b.cpu - a.cpu || b.memBytes - a.memBytes || a.pid - b.pid);
    else list.sort((a, b) => b.memBytes - a.memBytes || a.pid - b.pid);
  } else if (sort === 'mem') {
    list.sort((a, b) => b.memBytes - a.memBytes || b.cpu - a.cpu || a.pid - b.pid);
  } else if (sort === 'pid') {
    list.sort((a, b) => a.pid - b.pid);
  } else {
    list.sort((a, b) => a.name.localeCompare(b.name) || a.pid - b.pid);
  }
  return list;
}

/** Keep the selected process inside its visible window. */
export function processScroll(itemsRows: number, total: number, selected: number, scroll: number): number {
  const visible = Math.max(1, itemsRows);
  if (total <= 0) return 0;
  const sel = Math.max(0, Math.min(total - 1, selected));
  let start = Math.max(0, Math.min(scroll, Math.max(0, total - visible)));
  if (sel < start) start = sel;
  if (sel >= start + visible) start = sel - visible + 1;
  return Math.max(0, Math.min(Math.max(0, total - visible), start));
}

function drawProcesses(c: Canvas, rect: Rect, data: Monitor, s: ViewState): void {
  const theme = s.theme;
  const list = sortProcesses(data.processes, s.sort, data.cpuReady);
  const inner = panel(c, rect, `PROCESSES · ${list.length}`, theme, s.time, 4);
  if (inner.columns < 16 || inner.rows < 2) return;

  const W = inner.columns;
  const nameX = 9;
  const memX = W - 8;
  const memPctRight = memX - 2;
  const memPctX = memPctRight - 5;
  const cpuPctRight = memPctX - 2;
  const cpuPctX = cpuPctRight - 6;
  const barW = W >= 58 ? 6 : 0;
  const barX = cpuPctX - 1 - barW;
  const nameEnd = (barW ? barX : cpuPctX) - 2;
  const nameW = Math.max(4, nameEnd - nameX);
  const active = (key: SortKey) => s.sort === key;
  const headStyle = (key: SortKey) =>
    tint(active(key) ? mixColor(theme.text, theme.ramp[0] ?? theme.text, 0.35) : theme.faint, active(key));

  const headerY = inner.y;
  const pidHead = active('pid') ? 'PID▲' : 'PID';
  c.label(inner.x + 8 - pidHead.length, headerY, pidHead, headStyle('pid'));
  const nameHead = active('name') ? 'PROCESS ▲' : 'PROCESS';
  c.label(inner.x + nameX, headerY, truncateText(nameHead, nameW), headStyle('name'));
  const cpuHead = active('cpu') ? 'CPU%▼' : 'CPU%';
  c.label(inner.x + cpuPctRight - cpuHead.length, headerY, cpuHead, headStyle('cpu'));
  const memPctHead = active('mem') ? 'MEM%▼' : 'MEM%';
  c.label(inner.x + memPctRight - memPctHead.length, headerY, memPctHead, headStyle('mem'));
  c.label(inner.x + memX + 5, headerY, 'MEM', tint(theme.faint));

  const itemsRows = inner.rows - 1;
  const total = list.length;
  if (total === 0) {
    const message = data.processesReady ? 'No processes reported' : `sampling processes${'.'.repeat(1 + (Math.floor(s.time / 350) % 3))}`;
    c.label(inner.x + 1, inner.y + 1, truncateText(message, inner.columns - 2), tint(theme.muted));
    return;
  }
  const selected = Math.max(0, Math.min(total - 1, s.selected));
  const start = processScroll(itemsRows, total, selected, s.scroll);
  const selectedBg = mixColor(theme.panel, rampAt(theme, 0.2), 0.17);
  const stripe = rampAt(theme, 0.2);
  for (let row = 0; row < itemsRows; row++) {
    const index = start + row;
    const proc = list[index];
    if (!proc) break;
    const y = inner.y + 1 + row;
    const isSelected = index === selected;
    if (isSelected) {
      c.fill(inner.x, y, inner.columns, 1, ' ', { bg: hex(selectedBg) });
    } else if (row % 2 === 1) {
      c.fill(inner.x, y, inner.columns, 1, ' ', { bg: hex(mixColor(theme.panel, theme.raised, 0.28)) });
    }

    const pidText = String(proc.pid).slice(-7).padStart(7);
    c.label(inner.x + 1, y, pidText, tint(isSelected ? theme.muted : theme.faint));
    c.label(inner.x + nameX, y, truncateText(proc.name, nameW), tint(isSelected ? 0xffffff : theme.text, isSelected));

    if (barW) {
      const heat = loadColor(theme, Math.min(1, proc.cpu / 100));
      const fill = Math.round(Math.min(1, proc.cpu / 100) * barW);
      for (let j = 0; j < barW; j++) {
        if (j < fill) {
          const color = mixColor(mixColor(theme.panel, heat, 0.55), heat, fill > 1 ? j / (fill - 1) : 1);
          c.label(inner.x + barX + j, y, '█', tint(color));
        } else {
          c.label(inner.x + barX + j, y, '░', tint(mixColor(theme.panel, theme.border, 0.62)));
        }
      }
    }

    const cpuText = proc.cpu >= 100 ? '100%' : proc.cpu >= 10 ? `${Math.round(proc.cpu)}%` : `${proc.cpu.toFixed(1)}%`;
    const cpuColor = proc.cpu >= 50 ? theme.crit : proc.cpu >= 20 ? theme.warn : rampAt(theme, 0.62);
    c.label(inner.x + cpuPctX + 6 - cpuText.length, y, cpuText, tint(cpuColor, isSelected || proc.cpu >= 20));
    const memPct = `${Math.round(proc.mem)}%`;
    c.label(inner.x + memPctX + 5 - memPct.length, y, memPct, tint(isSelected ? rampAt(theme, 0.3, true) : theme.muted));
    const memText = formatBytes(proc.memBytes, 1);
    c.label(inner.x + memX + 8 - memText.length, y, memText, tint(isSelected ? theme.text : theme.muted));
    if (isSelected) c.label(inner.x, y, '▌', { fg: hex(stripe), bg: hex(selectedBg), bold: true });
  }
}

function drawSystem(c: Canvas, rect: Rect, data: Monitor, s: ViewState): void {
  const theme = s.theme;
  const inner = panel(c, rect, 'SYSTEM', theme, s.time, 3);
  if (inner.columns < 16 || inner.rows < 2) return;
  let y = inner.y;
  const bottom = inner.y + inner.rows;

  const drawDisk = (disk: DiskRow): boolean => {
    if (y + 1 >= bottom) return false;
    const share = disk.total > 0 ? Math.max(0, Math.min(1, disk.used / disk.total)) : 0;
    const pct = `${Math.round(share * 100)}%`;
    const free = `free ${formatBytes(disk.free)}`;
    const hasFree = free.length + 10 <= inner.columns;
    const name = truncateText(disk.name, Math.max(3, inner.columns - pct.length - (hasFree ? free.length : 0) - 4));
    c.label(inner.x, y, name, tint(theme.text, true));
    c.label(inner.x + name.length + 1, y, pct, tint(loadColor(theme, share), true));
    if (hasFree) c.label(inner.x + inner.columns - free.length, y, free, tint(theme.faint));
    y++;
    gradientBar(c, inner.x, y, inner.columns, share, theme, 3, s.time);
    y++;
    return true;
  };

  for (const disk of data.disks) {
    if (!drawDisk(disk)) break;
  }

  const sys = data.system;
  const info: [string, string][] = [
    ['Host', sys.hostname],
    ['OS', `${sys.os} · ${sys.arch}`],
    ['Uptime', formatDuration(sys.uptime)],
  ];
  if ((sys.load[0] ?? 0) > 0) info.push(['Load', sys.load.map(value => value.toFixed(2)).join(' ')]);
  else info.push(['Tasks', `${sys.processes} processes`]);
  if (sys.speedGHz > 0) info.push(['Clock', `${sys.cores} threads @ ${sys.speedGHz.toFixed(1)} GHz`]);
  else info.push(['Cores', `${sys.cores} threads`]);
  if (sys.model) info.push(['CPU', sys.model]);
  info.push(['Memory', `${formatBytes(data.memory.used)} / ${formatBytes(data.memory.total)}`]);
  if (data.memory.swapTotal > 0) {
    info.push(['Swap', `${formatBytes(data.memory.swapUsed)} / ${formatBytes(data.memory.swapTotal)}`]);
  }
  if (data.network.available) {
    info.push(['Net', `▼ ${formatBytes(data.network.totalRx)} · ▲ ${formatBytes(data.network.totalTx)}`]);
  }

  const remaining = bottom - y;
  if (remaining < 3) return;
  c.label(inner.x, y, '─'.repeat(inner.columns), tint(mixColor(theme.panel, theme.border, 0.8)));
  y++;
  const valueW = inner.columns - 7;
  if (valueW < 6) return;
  for (const [key, raw] of info) {
    if (y >= bottom) break;
    c.label(inner.x, y, key.padEnd(6), tint(theme.faint));
    c.label(inner.x + 7, y, truncateText(raw, valueW), tint(key === 'CPU' ? theme.muted : theme.text));
    y++;
  }
}

function drawHeader(c: Canvas, data: Monitor, s: ViewState): void {
  const theme = s.theme;
  const cols = c.width;
  c.shader(
    0,
    0,
    cols,
    1,
    (x, y, time) => {
      const pos = x / Math.max(1, cols - 1);
      const accent = rampAt(theme, pos * 0.85 + Math.sin(time / 4.5) * 0.06, true);
      const base = mixColor(theme.base, accent, 0.11 + 0.05 * Math.sin(x / 11 + time * 1.4));
      return y === 0 ? mixColor(base, 0xffffff, 0.035) : base;
    },
    s.time / 1000,
  );

  const logo = '● btop·x';
  let x = 1;
  let logoEnd = x + logo.length;
  for (let i = 0; i < logo.length; i++) {
    const color = mixColor(rampAt(theme, i * 0.11 + s.time / 2700, true), 0xffffff, 0.18);
    c.label(x++, 0, logo[i] ?? '', { fg: hex(color), bg: 'transparent', bold: true });
  }
  if (cols >= 96) {
    c.label(logoEnd + 2, 0, 'system monitor', { fg: hex(theme.muted), bg: 'transparent' });
    logoEnd += 16;
  }

  type Segment = { width: number; draw: (at: number) => void };
  const segments: Segment[] = [];
  if (s.paused) {
    const text = ' PAUSED ';
    segments.push({
      width: text.length,
      draw: at => c.label(at, 0, text, { fg: hex(theme.base), bg: hex(theme.warn), bold: true }),
    });
  }
  const themeChip = ` ${theme.name} `;
  const themeFg = rampAt(theme, 0.08, true);
  const themeBg = mixColor(theme.panel, themeFg, 0.24);
  segments.push({
    width: themeChip.length,
    draw: at => c.label(at, 0, themeChip, { fg: hex(themeFg), bg: hex(themeBg), bold: true }),
  });
  const clock = clockText(s.now);
  segments.push({
    width: clock.length,
    draw: at => c.label(at, 0, clock, { fg: hex(theme.text), bg: 'transparent', bold: true }),
  });
  if (cols >= 100) {
    const text = `${s.fps} fps`;
    segments.push({ width: text.length, draw: at => c.label(at, 0, text, { fg: hex(theme.faint), bg: 'transparent' }) });
  }
  if (cols >= 112) {
    const text = `up ${formatDuration(data.system.uptime)}`;
    segments.push({ width: text.length, draw: at => c.label(at, 0, text, { fg: hex(theme.muted), bg: 'transparent' }) });
  }
  if (cols >= 126) {
    const text = truncateText(data.system.hostname, 18);
    segments.push({ width: text.length, draw: at => c.label(at, 0, text, { fg: hex(theme.muted), bg: 'transparent' }) });
  }

  let right = cols - 1;
  for (const segment of segments) {
    const at = right - segment.width;
    if (at < logoEnd + 1) continue;
    segment.draw(at);
    right = at - 2;
  }
}

function drawFooter(c: Canvas, s: ViewState): void {
  const theme = s.theme;
  const y = c.height - 1;
  c.fill(0, y, c.width, 1, ' ', { bg: hex(mixColor(theme.base, theme.panel, 0.5)) });
  const items: [string, string][] = [
    ['Q', 'quit'],
    ['Space', s.paused ? 'resume' : 'pause'],
    ['Tab', 'theme'],
    ['↑↓', 'select'],
    ['C', 'cpu'],
    ['M', 'mem'],
    ['Wheel', 'scroll'],
  ];
  let x = 1;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item) break;
    const [key, label] = item;
    const needed = key.length + 2 + 1 + label.length + 2;
    if (x + needed > c.width) break;
    x = chip(c, x, y, key, label, theme, i);
  }
  const sortText = `sort ${s.sort.toUpperCase()}`;
  const rightX = c.width - sortText.length - 2;
  if (rightX > x + 2) c.label(rightX, y, sortText, tint(theme.faint));
}

/** Paint one complete frame of the system monitor. */
export function drawMonitor(c: Canvas, data: Monitor, s: ViewState): void {
  const theme = s.theme;
  c.fill(0, 0, c.width, c.height, ' ', { bg: hex(theme.base) });
  if (c.width < 8 || c.height < 4) return;
  drawHeader(c, data, s);
  const layout = layoutMonitor(c.width, c.height);
  if (layout.mode === 'tiny') {
    const lines = ['btop·x needs 60 x 22', 'Resize the terminal or press Q to quit.'];
    const mid = Math.floor(c.height / 2);
    lines.forEach((line, index) => {
      const text = truncateText(line, c.width);
      c.label(
        Math.max(0, Math.floor((c.width - text.length) / 2)),
        Math.max(1, mid - 1 + index),
        text,
        tint(index === 0 ? theme.text : theme.muted, index === 0),
      );
    });
    drawFooter(c, s);
    return;
  }
  if (layout.cpu) drawCpu(c, layout.cpu, data, s);
  if (layout.memory) drawMemory(c, layout.memory, data, s);
  if (layout.network) drawNetwork(c, layout.network, data, s);
  if (layout.processes) drawProcesses(c, layout.processes, data, s);
  if (layout.disks) drawSystem(c, layout.disks, data, s);
  drawFooter(c, s);
}
