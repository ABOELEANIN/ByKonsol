// Appearance themes (21 Dec 2026): ready-made themes plus themes a user builds and saves.
// A theme is 8 colours and a base (dark or light). Every other shade the app uses (--byk-dim, --byk-faint…)
// is mixed from those 8, so a user only ever picks the colours they can see.

export type ThemeMode = 'dark' | 'light'
export type ThemeColors = {
  bg: string // page background
  surface: string // cards and panels
  border: string // lines between things
  text: string // main text
  sub: string // labels and secondary text
  a1: string // accent 1 (links, buttons, selected)
  a2: string // accent 2
  a3: string // accent 3 (gradient end)
}
export type ThemeDef = ThemeColors & { id: string; name: string; mode: ThemeMode }

/** The app's built-in look. These two need no extra CSS: globals.css already describes them. */
export const DEFAULT_DARK = 'void'
export const DEFAULT_LIGHT = 'daylight'
export const OCEAN = ['#38bdf8', '#6366f1', '#a855f7'] as const

export const PRESETS: ThemeDef[] = [
  {
    id: 'void',
    name: 'VOID DARK',
    mode: 'dark',
    bg: '#06080d',
    surface: '#0a0d18',
    border: '#0e1420',
    text: '#f1f5f9',
    sub: '#94a3b8',
    a1: '#38bdf8',
    a2: '#6366f1',
    a3: '#a855f7',
  },
  {
    id: 'daylight',
    name: 'DAYLIGHT',
    mode: 'light',
    bg: '#f4f6fa',
    surface: '#ffffff',
    border: '#e2e8f0',
    text: '#0f172a',
    sub: '#475569',
    a1: '#38bdf8',
    a2: '#6366f1',
    a3: '#a855f7',
  },
  {
    id: 'navy',
    name: 'MIDNIGHT NAVY',
    mode: 'dark',
    bg: '#0a1222',
    surface: '#101b30',
    border: '#1c2b47',
    text: '#e7eef9',
    sub: '#9fb1ca',
    a1: '#60a5fa',
    a2: '#3b82f6',
    a3: '#22d3ee',
  },
  {
    id: 'forest',
    name: 'FOREST',
    mode: 'dark',
    bg: '#06110c',
    surface: '#0b1a13',
    border: '#15291f',
    text: '#ecf6ef',
    sub: '#9cbaa9',
    a1: '#34d399',
    a2: '#10b981',
    a3: '#14b8a6',
  },
  {
    id: 'royal',
    name: 'ROYAL PURPLE',
    mode: 'dark',
    bg: '#0e0919',
    surface: '#160f27',
    border: '#251a3c',
    text: '#f4effc',
    sub: '#b4a7cd',
    a1: '#c084fc',
    a2: '#a855f7',
    a3: '#ec4899',
  },
  {
    id: 'graphite',
    name: 'GRAPHITE AMBER',
    mode: 'dark',
    bg: '#111112',
    surface: '#1a1a1c',
    border: '#2a2a2e',
    text: '#f4f4f5',
    sub: '#a1a1aa',
    a1: '#fbbf24',
    a2: '#f59e0b',
    a3: '#ea580c',
  },
  {
    id: 'contrast',
    name: 'HIGH CONTRAST',
    mode: 'dark',
    bg: '#000000',
    surface: '#0a0a0a',
    border: '#52525b',
    text: '#ffffff',
    sub: '#e4e4e7',
    a1: '#22d3ee',
    a2: '#facc15',
    a3: '#f472b6',
  },
  {
    id: 'sand',
    name: 'DESERT SAND',
    mode: 'light',
    bg: '#f6f1e8',
    surface: '#fffdf8',
    border: '#e6dac6',
    text: '#2a2017',
    sub: '#6b5946',
    a1: '#d97706',
    a2: '#c2410c',
    a3: '#b45309',
  },
  {
    id: 'arctic',
    name: 'ARCTIC',
    mode: 'light',
    bg: '#edf5fa',
    surface: '#ffffff',
    border: '#d2e3ee',
    text: '#0b2537',
    sub: '#45637a',
    a1: '#0284c7',
    a2: '#4f46e5',
    a3: '#0d9488',
  },
]

export const COLOR_KEYS: (keyof ThemeColors)[] = ['bg', 'surface', 'border', 'text', 'sub', 'a1', 'a2', 'a3']
export const COLOR_LABELS: Record<keyof ThemeColors, string> = {
  bg: 'BACKGROUND',
  surface: 'CARDS',
  border: 'BORDERS',
  text: 'TEXT',
  sub: 'SECONDARY TEXT',
  a1: 'ACCENT 1',
  a2: 'ACCENT 2',
  a3: 'ACCENT 3',
}

const HEX = /^#[0-9a-f]{6}$/
export const isHex = (v: unknown): v is string => typeof v === 'string' && HEX.test(v.toLowerCase())
export const hexRgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
const toHex = (n: number[]) =>
  '#' +
  n
    .map(x =>
      Math.round(Math.max(0, Math.min(255, x)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
/** a mixed with b; w = share of b (0..1) */
export const mix = (a: string, b: string, w: number) => {
  const A = hexRgb(a),
    B = hexRgb(b)
  return toHex(A.map((x, i) => x * (1 - w) + B[i] * w))
}

const plainId = (id: unknown) =>
  String(id || '')
    .replace(/[^a-z0-9_-]/gi, '')
    .slice(0, 40)

/** A theme read from storage, or null when it is broken. Only #rrggbb colours pass, so nothing else reaches CSS. */
export function cleanTheme(raw: unknown): ThemeDef | null {
  if (!raw || typeof raw !== 'object') return null
  const t = raw as Record<string, unknown>
  const mode = t.mode === 'dark' || t.mode === 'light' ? t.mode : ''
  if (!mode || !COLOR_KEYS.every(k => isHex(t[k]))) return null
  const id = plainId(t.id)
  if (!id) return null
  const out: Record<string, unknown> = { id, name: String(t.name || 'MY THEME').slice(0, 40), mode }
  for (const k of COLOR_KEYS) out[k] = (t[k] as string).toLowerCase()
  return out as ThemeDef
}

/** CSS that turns the whole app into this theme ('' for the built-in looks). */
export function themeCss(t: ThemeDef): string {
  if (t.id === DEFAULT_DARK || t.id === DEFAULT_LIGHT) return ''
  const { bg, surface, border, text, sub, a1, a2, a3 } = t
  const v: Record<string, string> = {
    bg,
    surface,
    border,
    text,
    sub,
    muted: mix(border, text, 0.14),
    line: mix(border, text, 0.06),
    dim: mix(sub, bg, 0.22),
    dim2: mix(sub, bg, 0.16),
    faint: mix(sub, bg, 0.28),
    faint2: mix(sub, bg, 0.36),
    faint3: mix(border, text, 0.1),
    text2: mix(text, sub, 0.15),
    text3: mix(text, sub, 0.35),
    sub2: mix(sub, bg, 0.1),
    sky: a1,
    indigo: a2,
    violet: a3,
  }
  const decl =
    Object.entries(v)
      .map(([k, c]) => `--byk-${k}:${c}!important;`)
      .join('') +
    `--byk-gradient:linear-gradient(90deg,${a1},${a2},${a3})!important;` +
    ['sky-300', 'sky-400', 'sky-500'].map(k => `--color-${k}:${a1}!important;`).join('') +
    ['indigo-400', 'indigo-500', 'indigo-600'].map(k => `--color-${k}:${a2}!important;`).join('') +
    ['violet-400', 'violet-500', 'purple-500'].map(k => `--color-${k}:${a3}!important;`).join('') +
    `color-scheme:${t.mode};`
  return `html{${decl}}`
}

export const findTheme = (id: string | undefined, custom: ThemeDef[]) =>
  PRESETS.find(p => p.id === id) || custom.find(c => c.id === id) || null
