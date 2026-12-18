import { hex, type Style } from 'tuirndr';

/** A full truecolor palette. Every panel, chart and accent reads from one theme. */
export interface Theme {
  name: string;
  base: number;
  panel: number;
  raised: number;
  border: number;
  text: number;
  muted: number;
  faint: number;
  ramp: [number, number, number, number, number];
  down: number;
  up: number;
  ok: number;
  warn: number;
  crit: number;
  cache: number;
}

export const THEMES: readonly Theme[] = [
  {
    name: 'Neon',
    base: 0x060913,
    panel: 0x0b1222,
    raised: 0x16223c,
    border: 0x223354,
    text: 0xe8f0ff,
    muted: 0x93a4c8,
    faint: 0x52627e,
    ramp: [0x22d3ee, 0x60a5fa, 0x818cf8, 0xc084fc, 0xf472b6],
    down: 0x38bdf8,
    up: 0xf472b6,
    ok: 0x34d399,
    warn: 0xfbbf24,
    crit: 0xfb7185,
    cache: 0x2dd4bf,
  },
  {
    name: 'Sunset',
    base: 0x130910,
    panel: 0x1e1020,
    raised: 0x311a30,
    border: 0x4a294a,
    text: 0xfff1e6,
    muted: 0xd4a9b8,
    faint: 0x8a6278,
    ramp: [0xffd166, 0xff9f1c, 0xff6b6b, 0xff4d9d, 0xb388ff],
    down: 0xffb703,
    up: 0xff5d8f,
    ok: 0x9bd45a,
    warn: 0xffb703,
    crit: 0xff4d6d,
    cache: 0xf4a261,
  },
  {
    name: 'Ocean',
    base: 0x03101c,
    panel: 0x071c2e,
    raised: 0x0e2f47,
    border: 0x1a4d68,
    text: 0xe6f7ff,
    muted: 0x8bb8d0,
    faint: 0x4c7994,
    ramp: [0x2dd4bf, 0x22d3ee, 0x0ea5e9, 0x2563eb, 0x7dd3fc],
    down: 0x2dd4bf,
    up: 0xff9e6b,
    ok: 0x2ec4b6,
    warn: 0xffd166,
    crit: 0xff6b6b,
    cache: 0x38bdf8,
  },
  {
    name: 'Matrix',
    base: 0x020a06,
    panel: 0x05130b,
    raised: 0x0c2517,
    border: 0x1a472b,
    text: 0xdcffe6,
    muted: 0x7fc79a,
    faint: 0x3f7a56,
    ramp: [0x00ff88, 0x4dff4d, 0x9dff00, 0xd4ff00, 0x00ffc8],
    down: 0x00ff88,
    up: 0xd4ff00,
    ok: 0x00ff88,
    warn: 0xffe14d,
    crit: 0xff4d6d,
    cache: 0x00ffc8,
  },
  {
    name: 'Candy',
    base: 0x110a1e,
    panel: 0x1a112e,
    raised: 0x2a1c48,
    border: 0x43306e,
    text: 0xfff0fb,
    muted: 0xc9b3e0,
    faint: 0x7e6a9c,
    ramp: [0xff7ad9, 0xc084fc, 0x818cf8, 0x5ce1ff, 0xffe066],
    down: 0x5ce1ff,
    up: 0xff7ad9,
    ok: 0x5ef2b8,
    warn: 0xffe066,
    crit: 0xff5d8f,
    cache: 0xb388ff,
  },
];

/** Blend two palettes so theme changes can animate color by color. */
export function blendTheme(a: Theme, b: Theme, share: number): Theme {
  const t = Math.max(0, Math.min(1, share));
  const mixColor = (from: number, to: number) => {
    if (from === to || t >= 1) return to;
    if (t <= 0) return from;
    const r = Math.round(((from >> 16) & 255) + (((to >> 16) & 255) - ((from >> 16) & 255)) * t);
    const g = Math.round(((from >> 8) & 255) + (((to >> 8) & 255) - ((from >> 8) & 255)) * t);
    const bl = Math.round((from & 255) + ((to & 255) - (from & 255)) * t);
    return (r << 16) | (g << 8) | bl;
  };
  return {
    name: t < 0.5 ? a.name : b.name,
    base: mixColor(a.base, b.base),
    panel: mixColor(a.panel, b.panel),
    raised: mixColor(a.raised, b.raised),
    border: mixColor(a.border, b.border),
    text: mixColor(a.text, b.text),
    muted: mixColor(a.muted, b.muted),
    faint: mixColor(a.faint, b.faint),
    ramp: [
      mixColor(a.ramp[0], b.ramp[0]),
      mixColor(a.ramp[1], b.ramp[1]),
      mixColor(a.ramp[2], b.ramp[2]),
      mixColor(a.ramp[3], b.ramp[3]),
      mixColor(a.ramp[4], b.ramp[4]),
    ],
    down: mixColor(a.down, b.down),
    up: mixColor(a.up, b.up),
    ok: mixColor(a.ok, b.ok),
    warn: mixColor(a.warn, b.warn),
    crit: mixColor(a.crit, b.crit),
    cache: mixColor(a.cache, b.cache),
  };
}

/** Interpolate a packed color. Local copy so paint code stays independent of tuirndr imports. */
export function mixColor(from: number, to: number, share: number): number {
  const t = Math.max(0, Math.min(1, share));
  const r = (from >> 16) & 255;
  const g = (from >> 8) & 255;
  const b = from & 255;
  return (
    (Math.round(r + (((to >> 16) & 255) - r) * t) << 16) |
    (Math.round(g + (((to >> 8) & 255) - g) * t) << 8) |
    Math.round(b + ((to & 255) - b) * t)
  );
}

/** Sample the theme ramp at 0..1. Out-of-range values wrap, so callers choose wrap vs clamp. */
export function rampAt(theme: Theme, position: number, wrap = false): number {
  let p = position;
  if (wrap) p = ((p % 1) + 1) % 1;
  else p = Math.max(0, Math.min(1, p));
  const scaled = p * (theme.ramp.length - 1);
  const index = Math.min(theme.ramp.length - 2, Math.floor(scaled));
  return mixColor(theme.ramp[index] ?? theme.ramp[0], theme.ramp[index + 1] ?? theme.ramp[4], scaled - index);
}

/** Text that keeps whatever background is already painted underneath. */
export function tint(fg: number, bold = false, dim = false): Style {
  return { fg: hex(fg), bg: 'transparent', bold, dim };
}

/** Text on an explicit panel or chip background. */
export function ink(fg: number, bg: number, bold = false): Style {
  return { fg: hex(fg), bg: hex(bg), bold };
}

/** A color that reads as important: cool at rest, hot near saturation. */
export function loadColor(theme: Theme, value: number): number {
  if (value >= 0.88) return theme.crit;
  if (value >= 0.7) return theme.warn;
  return rampAt(theme, 0.1 + value * 0.45);
}
