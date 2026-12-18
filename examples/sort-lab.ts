import { PixelBuffer, mix, run, type Style } from 'tuirndr';

type Step = { left: number; right: number; action: 'compare' | 'swap' | 'compare-swap' };

function* insertion(values: number[]): Generator<Step, void> {
  for (let index = 1; index < values.length; index++) {
    for (let right = index; right > 0; right--) {
      const left = right - 1;
      const swapped = values[left] > values[right];
      if (swapped) [values[left], values[right]] = [values[right], values[left]];
      yield { left, right, action: swapped ? 'compare-swap' : 'compare' };
      if (!swapped) break;
    }
  }
}

function* selection(values: number[]): Generator<Step, void> {
  for (let start = 0; start < values.length - 1; start++) {
    let minimum = start;
    for (let right = start + 1; right < values.length; right++) {
      const left = minimum;
      if (values[right] < values[minimum]) minimum = right;
      yield { left, right, action: 'compare' };
    }
    if (minimum !== start) {
      [values[start], values[minimum]] = [values[minimum], values[start]];
      yield { left: start, right: minimum, action: 'swap' };
    }
  }
}

const algorithms = [
  { name: 'Insertion', description: 'Move each value left into the sorted prefix.', steps: insertion },
  { name: 'Selection', description: 'Find the minimum and move it to the front.', steps: selection },
];
const rates = [8, 16, 24, 40, 60];
const palette = { base: '#10151f', plot: '#171f2e', line: '#34435b', ink: '#eef3fa', soft: '#a1b3cd', accent: '#7be6cf' } as const;
const ink: Style = { fg: palette.ink, bg: 'transparent' };
const soft: Style = { fg: palette.soft, bg: 'transparent' };
const accent: Style = { fg: palette.accent, bg: 'transparent', bold: true };

let sample = [9, 2, 16, 5, 19, 11, 3, 14, 8, 18, 1, 12, 6, 20, 10, 4, 15, 7, 17, 13];
let values = sample.slice();
let algorithm = 0;
let sequence = algorithms[algorithm].steps(values);
let speed = 2;
let state: 'paused' | 'running' | 'sorted' = 'paused';
let active: Step | undefined;
let comparisons = 0;
let swaps = 0;
let elapsed = 0;

function reset() {
  values = sample.slice();
  sequence = algorithms[algorithm].steps(values);
  active = undefined;
  comparisons = swaps = elapsed = 0;
  state = 'paused';
}

function advance() {
  const step = sequence.next();
  if (step.done) {
    active = undefined;
    state = 'sorted';
    return;
  }
  active = step.value;
  if (active.action !== 'swap') comparisons++;
  if (active.action !== 'compare') swaps++;
}

run({
  fps: 30,
  tick(ms) {
    if (state !== 'running') return;
    const interval = 1000 / rates[speed];
    elapsed = Math.min(elapsed + ms, 250);
    while (elapsed >= interval && state === 'running') {
      elapsed -= interval;
      advance();
    }
  },
  key({ name }, app) {
    switch (name) {
      case 'q': case 'escape': app.stop(); break;
      case 'space':
        if (state === 'sorted') reset();
        elapsed = 0;
        state = state === 'running' ? 'paused' : 'running';
        break;
      case 'return': case 'enter':
        if (state === 'sorted') reset();
        state = 'paused';
        advance();
        break;
      case 'tab': algorithm = (algorithm + 1) % algorithms.length; reset(); break;
      case 'left': speed = Math.max(0, speed - 1); break;
      case 'right': speed = Math.min(rates.length - 1, speed + 1); break;
      case 'r': reset(); break;
      case 'n':
        sample = sample.slice();
        for (let i = sample.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [sample[i], sample[j]] = [sample[j], sample[i]];
        }
        reset();
        break;
    }
  },
  draw(c) {
    const { width, height } = c;
    c.clear({ bg: palette.base });
    if (width < 40 || height < 15) {
      c.label(0, Math.floor(height / 2), 'Resize to 40x15 or Q to quit', soft);
      return;
    }

    const current = algorithms[algorithm];
    const status = state.toUpperCase();
    c.label(2, 1, 'SORT LAB', accent)
      .label(width - status.length - 2, 1, status, state === 'paused' ? soft : accent)
      .label(2, 3, current.name.toUpperCase(), { ...ink, bold: true });
    if (width >= 64) c.label(15, 3, current.description, soft);

    const plotHeight = height - 11;
    const plotWidth = width - 8;
    const plot = new PixelBuffer(plotWidth, plotHeight).clear(0x171f2e);
    for (let line = 0; line < 4; line++) {
      plot.fill(0, Math.floor(line * plot.height / 4), plot.width, 1, 0x28364b);
    }
    values.forEach((value, index) => {
      const start = Math.floor(index * plotWidth / values.length);
      const end = Math.floor((index + 1) * plotWidth / values.length);
      const barWidth = Math.max(1, end - start - 1);
      const barHeight = Math.ceil(value / values.length * plot.height);
      const highlighted = active?.left === index || active?.right === index;
      const color = highlighted ? (active?.action === 'compare' ? '#f9de89' : '#f7b985')
        : mix('#6179d7', palette.accent, value / values.length);
      const y = plot.height - barHeight;
      plot.fill(start, y, barWidth, barHeight, Number.parseInt(mix(color, palette.plot, 0.28).slice(1), 16));
      plot.fill(start, y, barWidth, 1, Number.parseInt(color.slice(1), 16));
    });
    c.box(2, 5, width - 4, plotHeight + 2, { fg: palette.line, bg: 'transparent', border: 'rounded', title: 'Values' });
    plot.draw(c, 4, 6);

    c.label(2, height - 4, `Comparisons ${comparisons}   Swaps ${swaps}   ${rates[speed]} steps/s`, ink);
    if (width >= 68) {
      c.label(width - 25, height - 4, '● Compare', { ...soft, fg: '#f9de89' })
        .label(width - 12, height - 4, '● Swap', { ...soft, fg: '#f7b985' });
    }
    if (width >= 81) {
      c.label(2, height - 2, 'Space Run/Pause   Enter Step   Tab Algorithm   ←/→ Speed   N Shuffle   R Reset   Q Quit', soft);
    } else {
      c.label(2, height - 2, 'Space Run/Pause  Enter Step  Tab Sort', soft)
        .label(2, height - 1, '←/→ Speed  N Shuffle  R Reset  Q Quit', soft);
    }
  },
});
