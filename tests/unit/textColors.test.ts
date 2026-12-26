// Text can be read in every ready-made theme (WCAG 2.2, 1.4.3). Also writes src/app/theme-text.css (npx vitest run -u).
import { describe, expect, it } from 'vitest'
import { contrast, inkOn, readable, textColorCss } from '@/features/appearance/lib/textColors'
import { findTheme, OCEAN, PRESETS } from '@/features/appearance/lib/themes'
import { appearanceCss } from '@/features/appearance/lib/useAppearance'

describe('readable text', () => {
  it('knows the contrast of two colours', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 1)
    expect(contrast('#38bdf8', '#ffffff')).toBeCloseTo(2.14, 1)
  })
  it.each(PRESETS.map(t => [t.name, t] as const))('%s: main text, secondary text and accents', (_, t) => {
    for (const on of [t.bg, t.surface]) {
      expect(contrast(t.text, on)).toBeGreaterThan(7)
      expect(contrast(t.sub, on)).toBeGreaterThan(4.5)
      for (const c of [t.a1, t.a2, t.a3, ...OCEAN, '#22c55e', '#fbbf24', '#ef4444'])
        expect(contrast(readable(c, t), on)).toBeGreaterThan(4.5)
    }
    for (const c of [t.a1, t.a2, t.a3]) expect(contrast(inkOn(c), c)).toBeGreaterThan(4.5)
  })
  it('leaves a colour alone that is already readable', () => {
    expect(readable('#129af1', PRESETS[0])).toBe('#129af1')
  })
  it('is part of a theme that is not built in, and of a theme somebody made', () => {
    const sand = findTheme('sand', [])!
    expect(appearanceCss({ theme: 'sand' })).toContain(readable(sand.a1, sand))
    const own = { ...sand, id: 'mine', a1: '#ffee00' }
    expect(appearanceCss({ theme: 'mine', custom: [own] })).toContain(readable('#ffee00', own))
    expect(appearanceCss({ theme: 'void' })).toBe('')
  })
  it('asks the browser only quick questions: ignoring capitals made a table of 100 rows take 2 seconds', () => {
    const css = PRESETS.map(t => textColorCss(t, 'html')).join('\n')
    expect(css).not.toMatch(/" i\]/)
    for (const rule of css.split('\n')) expect(rule).toMatch(/^html :is\(\[style\*="(#|var)/) // the short question first
    expect(css).toContain('"color:#4754E8"') // capitals are listed instead
  })
  it('src/app/theme-text.css is up to date', async () => {
    const css = [
      '/* Accent-coloured text of the two built-in themes. Written by tests/unit/textColors.test.ts: npx vitest run -u */',
      textColorCss(PRESETS[0], "html:not([data-theme='light'])"),
      textColorCss(PRESETS[1], "html[data-theme='light']"),
      '',
    ].join('\n')
    await expect(css).toMatchFileSnapshot('../../src/app/theme-text.css')
  })
})
