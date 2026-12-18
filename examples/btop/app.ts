import { frameApp, Spring, type App } from 'tuirndr';
import { createMonitor, HISTORY, type Monitor } from './collect.ts';
import { blendTheme, THEMES, type Theme } from './theme.ts';
import { drawMonitor, layoutMonitor, processScroll, type SortKey, type ViewState } from './view.ts';

function easeOut(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - (1 - clamped) ** 3;
}

/** Build the interactive monitor app. Tests can pass a canned Monitor. */
export function btop(monitor: Monitor = createMonitor()): App {
  let themeIndex = 0;
  let fromTheme: Theme = THEMES[0]!;
  let toTheme: Theme = fromTheme;
  let transition = 1;
  let activeTheme: Theme = fromTheme;
  let paused = false;
  let sort: SortKey = 'cpu';
  let selected = 0;
  let scroll = 0;
  let lastColumns = 0;
  let lastRows = 0;
  let netPeak: Spring | null = null;

  function changeTheme(direction: number) {
    const count = THEMES.length;
    themeIndex = (themeIndex + direction + count) % count;
    fromTheme = activeTheme;
    toTheme = THEMES[themeIndex] ?? fromTheme;
    transition = 0;
  }

  function processLayout() {
    const layout = layoutMonitor(lastColumns, lastRows);
    if (!layout.processes) return undefined;
    const itemsRows = layout.processes.rows - 3;
    return { layout, itemsRows };
  }

  function moveSelection(delta: number) {
    const total = monitor.processes.length;
    if (total <= 0) return;
    selected = Math.max(0, Math.min(total - 1, selected + delta));
  }

  return frameApp({
    fps: 30,
    mouse(event) {
      const info = processLayout();
      if (!info || !info.layout.processes) return;
      const rect = info.layout.processes;
      if (event.button === 'wheelUp' || event.button === 'wheelDown') {
        if (event.x < rect.x || event.x >= rect.x + rect.columns || event.y < rect.y || event.y >= rect.y + rect.rows) {
          return;
        }
        moveSelection(event.button === 'wheelUp' ? -2 : 2);
        return;
      }
      if (event.button === 'left' && event.action === 'down') {
        if (event.x < rect.x || event.x >= rect.x + rect.columns) return;
        const row = event.y - (rect.y + 2);
        if (row < 0 || row >= info.itemsRows) return;
        const index = scroll + row;
        if (index < monitor.processes.length) selected = index;
      }
    },
    key({ name, shift }, app) {
      if (name === 'q' || name === 'escape') {
        monitor.dispose();
        app.stop();
        return;
      }
      if (name === 'space') {
        paused = !paused;
        return;
      }
      if (name === 'tab' || name === 't') {
        changeTheme(name === 'tab' && shift ? -1 : 1);
        return;
      }
      if (name === 'c' || name === 'm' || name === 'p' || name === 'n') {
        sort = name === 'c' ? 'cpu' : name === 'm' ? 'mem' : name === 'p' ? 'pid' : 'name';
        selected = 0;
        scroll = 0;
        return;
      }
      if (name === 'up' || name === 'k') {
        moveSelection(-1);
        return;
      }
      if (name === 'down' || name === 'j') {
        moveSelection(1);
        return;
      }
      const page = processLayout()?.itemsRows || 8;
      if (name === 'pageup') {
        moveSelection(-page);
        return;
      }
      if (name === 'pagedown') {
        moveSelection(page);
      }
    },
    view(frame) {
      const { columns, rows } = frame.rect;
      lastColumns = columns;
      lastRows = rows;
      const delta = paused ? 0 : frame.delta;
      monitor.advance(delta);
      transition = Math.min(1, transition + frame.delta / 420);
      activeTheme = transition >= 1 ? toTheme : blendTheme(fromTheme, toTheme, easeOut(transition));

      let peakTarget = 0;
      for (let i = 0; i < HISTORY; i++) {
        peakTarget = Math.max(peakTarget, (monitor.network.rxHistory[i] ?? 0) * 1.18, (monitor.network.txHistory[i] ?? 0) * 1.18);
      }
      peakTarget = Math.max(1024, peakTarget);
      if (!netPeak) {
        // Wait for the first real sample so the chart does not start clipped at 1 KB/s.
        if (peakTarget > 1024) netPeak = new Spring(peakTarget, 1.1);
      } else if (netPeak.value * 4 < peakTarget) {
        // A burst far above the current scale snaps instead of sitting clipped for a second.
        netPeak = new Spring(peakTarget, 1.1);
      } else {
        netPeak.to(peakTarget).update(delta);
      }

      const total = monitor.processes.length;
      if (total > 0) selected = Math.max(0, Math.min(total - 1, selected));
      const layout = layoutMonitor(columns, rows);
      if (layout.processes) {
        const itemsRows = layout.processes.rows - 3;
        if (itemsRows > 0) scroll = processScroll(itemsRows, total, selected, scroll);
      }

      const state: ViewState = {
        theme: activeTheme,
        time: frame.time,
        paused,
        sort,
        selected,
        scroll,
        netPeak: netPeak ? Math.max(1024, netPeak.value) : 1024,
        fps: frame.fps,
        pointer: frame.pointer,
        now: new Date(),
      };
      drawMonitor(frame.canvas, monitor, state);
    },
  });
}
