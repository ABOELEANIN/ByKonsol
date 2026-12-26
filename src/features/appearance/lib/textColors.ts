// Readable text in every theme (WCAG 2.2, 1.4.3: at least 4.5 to 1).
// Many screens write an accent colour straight into an inline style. A colour that is fine for a line or an icon can be too weak
// for text, most of all on a light theme (sky blue on white is 2.1 to 1). These rules keep the colour for lines, icons and
// backgrounds, and give text the nearest shade that can be read on this theme's page and cards.
// The rules of the two built-in themes are in src/app/theme-text.css, written by tests/unit/textColors.test.ts (npx vitest run -u).
import { DEFAULT_DARK, hexRgb, mix, OCEAN, type ThemeDef } from './themes'

const MIN = 4.6

/** The accent colours that the screens use for text */
const TEXT_ACCENTS = [
  ...OCEAN,
  ...['#38bdf8', '#6366f1', '#a855f7'], // the accents before the brand guide: colours people saved still hold them
  ...[
    '#22c55e',
    '#fb7185',
    '#fbbf24',
    '#ef4444',
    '#f97316',
    '#0ea5e9',
    '#eab308',
    '#f59e0b',
    '#14b8a6',
    '#facc15',
    '#f87171',
  ],
  ...[
    '#ec4899',
    '#2dd4bf',
    '#16a34a',
    '#fb923c',
    '#818cf8',
    '#60a5fa',
    '#34d399',
    '#10b981',
    '#0891b2',
    '#f472b6',
    '#f43f5e',
  ],
  ...[
    '#dc2626',
    '#b91c1c',
    '#7c3aed',
    '#1d4ed8',
    '#8b5cf6',
    '#3b82f6',
    '#0a66c2',
    '#4285f4',
    '#06b6d4',
    '#c084fc',
    '#94a3b8',
    '#64748b',
  ],
]

const channel = (x: number) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4)
const luminance = (hex: string) => {
  const [r, g, b] = hexRgb(hex).map(channel)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** WCAG contrast of two colours, 1 (the same) to 21 (black on white) */
export const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** The nearest shade of a colour that can be read on the page, on a card and on a light tint of itself on either (chips) */
export function readable(color: string, t: Pick<ThemeDef, 'bg' | 'surface' | 'mode'>): string {
  const behind = [t.bg, t.surface, mix(t.surface, color, 0.14), mix(t.bg, color, 0.14)]
  const end = t.mode === 'dark' ? '#ffffff' : '#000000'
  for (let w = 0; w < 1; w += 0.04) {
    const c = mix(color, end, w)
    if (behind.every(b => contrast(c, b) >= MIN)) return c
  }
  return end
}

/** Black or white, whichever is easier to read on this background */
export const inkOn = (background: string) =>
  contrast('#000000', background) >= contrast('#ffffff', background) ? '#000000' : '#ffffff'

// The browser tries every rule on every element, so a table of 100 rows is asked these questions a million times. Two things
// keep that fast: no "i" in an attribute selector (ignoring capitals is 20 times slower, so both ways to write a colour are
// listed), and one short question first (`mentions`), which nearly every element answers with no.
const written = (hex: string) => [hex, hex.toUpperCase()]
const rgb = (hex: string) => `rgb(${hexRgb(hex).join(', ')})`
// An inline style is "color:#129AF1" when the server wrote it and "color: rgb(18, 154, 241)" when the browser did
const forms = (hex: string) => [...written(hex).map(h => `:${h}`), `: ${rgb(hex)}`]
const mentions = (...parts: string[]) => `:is(${parts.map(p => `[style*="${p}"]`).join(', ')})`
// The public website and the language chooser are always dark and have their own colours
const ELSEWHERE = ':not(.byk-land *, .byk-lang-gate *)'
const property = (name: string, value: string) =>
  `[style^="${name}${value}"], [style*=";${name}${value}"], [style*="; ${name}${value}"]`

/** CSS that makes accent-coloured text readable in this theme. root: the selector that stands for the theme */
export function textColorCss(t: ThemeDef, root: string): string {
  const accents = Array.from(new Set([...TEXT_ACCENTS, t.a1, t.a2, t.a3]))
  const rules: string[] = []
  for (const c of accents) {
    const r = readable(c, t)
    if (r !== c)
      rules.push(
        `${root} ${mentions(...written(c), rgb(c))}:is(${forms(c)
          .map(f => property('color', f))
          .join(', ')})${ELSEWHERE} { color: ${r} !important; }`,
      )
  }
  // Buttons filled with an accent write their text in the page colour: that is only readable on some of them
  const variables = Object.entries({ sky: t.a1, indigo: t.a2, violet: t.a3 })
  const fillsOf = (ink: string) => [
    ...accents.filter(c => inkOn(c) === ink).flatMap(forms),
    ...variables.filter(([, c]) => inkOn(c) === ink).flatMap(([v]) => [`:var(--byk-${v})`, `: var(--byk-${v})`]),
  ]
  for (const ink of ['#000000', '#ffffff']) {
    const fills = fillsOf(ink).map(f => property('background', f))
    if (!fills.length) continue
    const texts = [':var(--byk-bg)', ': var(--byk-bg)'].map(f => property('color', f))
    rules.push(
      `${root} ${mentions('var(--byk-bg)')}:is(${texts.join(', ')}):is(${fills.join(', ')})${ELSEWHERE} { color: ${ink} !important; }`,
    )
  }
  for (const [name, c] of variables) {
    const r = readable(c, t)
    if (r !== c)
      rules.push(
        `${root} ${mentions(`var(--byk-${name})`)}:is(${[`:var(--byk-${name})`, `: var(--byk-${name})`].map(f => property('color', f)).join(', ')})${ELSEWHERE} { color: ${r} !important; }`,
      )
  }
  if (t.id === DEFAULT_DARK) return rules.join('\n') // globals.css has readable hint colours for the built-in dark theme
  // Hints and small notes use the shades meant for lines; as text they get the quietest shade that can be read
  const quiet = readable(mix(t.sub, t.bg, 0.25), t)
  const shades = ['dim', 'dim2', 'faint', 'faint2', 'faint3', 'muted', 'border', 'line']
  const hints = shades.flatMap(v => [`:var(--byk-${v})`, `: var(--byk-${v})`]).map(f => property('color', f))
  rules.push(
    `${root} ${mentions(...shades.map(v => `var(--byk-${v})`))}:is(${hints.join(', ')})${ELSEWHERE} { color: ${quiet} !important; }`,
  )
  return rules.join('\n')
}
