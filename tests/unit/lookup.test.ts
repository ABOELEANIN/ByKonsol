// How the screens find the translation of a text (src/infra/i18n/lookup.ts).
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { addTranslation, buildDict, setLanguage, translateText } from '@/infra/i18n/lookup'
import type { Locale } from '@/infra/i18n/messages'

function screen(locale: Locale, texts: Record<string, string>) {
  setLanguage(locale)
  const m = buildDict(locale, {})
  for (const [en, t] of Object.entries(texts)) addTranslation(m, en, t, true)
  return (s: string) => translateText(m, s)
}
afterEach(() => setLanguage('en'))

describe('translateText', () => {
  it('writes the signs around a text once, also for texts from the database', () => {
    const t = screen('ru', { '+ NEW ICD': '+ НОВАЯ ICD', 'All APIs are off.': 'Все API отключены.' })
    expect(t('+ NEW ICD')).toBe('+ НОВАЯ ICD')
    expect(t('All APIs are off.')).toBe('Все API отключены.')
    expect(t('All APIs are off')).toBe('Все API отключены')
  })
  it('keeps the good, the site and the amounts when the database refuses a stock move', () => {
    const text =
      'Not enough stock of {a} at site {b}: {c} in this bin and lot, {d} needed. Check the quantity, bin and lot.'
    const said = text.replace('{a}', 'OIL-1').replace('{b}', 'CAIRO').replace('{c}', '45').replace('{d}', '45.5')
    for (const locale of ['ar', 'tr', 'fr', 'es', 'zh-CN'] as const) {
      const dict = JSON.parse(readFileSync(`src/infra/i18n/dict/${locale}.json`, 'utf8'))
      const shown = screen(locale, { [text]: dict[text] })(said)
      expect(shown).not.toBe(said)
      for (const part of ['OIL-1', 'CAIRO', '45', '45.5']) expect(shown).toContain(part)
    }
  })
  it('ends a sentence the way the language does', () => {
    expect(screen('ja', { 'Nothing here yet.': 'まだ何もありません。' })('Nothing here yet.')).toBe(
      'まだ何もありません。',
    )
    expect(screen('hi', { 'Nothing here yet.': 'अभी कुछ नहीं है।' })('Nothing here yet.')).toBe('अभी कुछ नहीं है।')
  })
  it('finds a text that is followed by a sign and another part', () => {
    const t = screen('de', { 'UPGRADE REQUESTS': 'UPGRADE-ANFRAGEN', ENDPOINTS: 'ENDPUNKTE' })
    expect(t('UPGRADE REQUESTS · ')).toBe('UPGRADE-ANFRAGEN · ')
    expect(t('ENDPOINTS (')).toBe('ENDPUNKTE (')
  })
  it('fills in names and numbers, in the order of the language', () => {
    const t = screen('tr', {
      'Take {a} out of {b}': '{a} kişisini {b} içinden çıkar',
      '{n} of {n} steps done': '{n} / {n} adım bitti',
    })
    expect(t('Take Mona Ali out of Sales Team')).toBe('Mona Ali kişisini Sales Team içinden çıkar')
    expect(t('2 of 3 steps done')).toBe('2 / 3 adım bitti')
    expect(screen('ja', { '{a} of {b} files': '{b} 件中 {a} 件' })('2 of 5 files')).toBe('5 件中 2 件')
  })
  it('translates a word that is filled in, and prefers the most exact text', () => {
    const t = screen('es', { 'Expand {a}': 'Expandir {a}', Sales: 'Ventas', 'Expand all {a}': 'Expandir todo {a}' })
    expect(t('Expand Sales')).toBe('Expandir Ventas')
    expect(t('Expand all Sales')).toBe('Expandir todo Ventas')
  })
  it('reads a count in front of a known word, and fixed numbers inside a text', () => {
    const t = screen('fr', {
      DEPARTMENTS: 'SERVICES',
      '{n} ready (3+ organizations)': '{n} prêts (3 organisations ou plus)',
    })
    expect(t('7 DEPARTMENTS')).toBe('7 SERVICES')
    expect(t('5 ready (3+ organizations)')).toBe('5 prêts (3 organisations ou plus)')
  })
  it('writes dates in the language of the page', () => {
    const t = screen('ar', { 'Last saved {a}': 'آخر حفظ {a}' })
    expect(t('23 Dec 2026')).toBe('23 ديسمبر 2026')
    expect(t('Dec 23, 2026, 03:27 AM')).toBe('23 ديسمبر 2026, 03:27 AM')
    expect(t('Last saved 23 Dec 2026')).toBe('آخر حفظ 23 ديسمبر 2026')
    expect(screen('de', {})('5 May 2026')).toBe('5. Mai 2026')
    expect(t('23 Dec 2026 Trading')).toBe('23 Dec 2026 Trading')
  })
  it('writes a date without its year, and the word of a state as the database keeps it', () => {
    const t = screen('fr', { 'HOME USE': 'MISE À LA CONSOMMATION', 'ORDER NO': 'N° DE COMMANDE' })
    expect(t('Dec 23, 10:00 AM')).toBe('23 déc., 10:00 AM')
    expect(t('HOME_USE')).toBe('MISE À LA CONSOMMATION')
    for (const s of ['ORDER_NO', 'SOME_CODE', 'NOT_KNOWN']) expect(t(s)).toBe(s)
  })
  it('puts known texts together, and leaves them alone when one part is not known', () => {
    const words = {
      VENDOR: 'مورد',
      CUSTOMER: 'عميل',
      REPORTS: 'التقارير',
      'MY MAP': 'خريطتي',
      'Full screen': 'ملء الشاشة',
    }
    const t = screen('ar', words)
    expect(t('VENDOR, CUSTOMER')).toBe('مورد، عميل')
    expect(t('REPORTS › VENDOR')).toBe('التقارير › مورد')
    expect(t('MY MAP (Full screen)')).toBe('خريطتي (ملء الشاشة)')
    for (const s of ['VENDOR, Nile Foods', 'Nile Foods (VENDOR)']) expect(t(s)).toBe(s)
  })
  it('leaves data alone', () => {
    const t = screen('fr', { 'Remove {a}': 'Retirer {a}', 'In {a}': 'Dans {a}', 'NEW {a}': 'NOUVEAU {a}' })
    for (const s of ['Nile Foods', 'New Cairo Trading', 'In transit since Monday', 'INV-1 · 2026-12-05'])
      expect(t(s)).toBe(s)
  })
})

describe('texts with little in them', () => {
  it('nothing to translate, too long, or too vague to find', () => {
    const t = screen('fr', { '{a} of {b}': '{a} de {b}', 'Saved {a} rows': 'Lignes {b} gardées', '…': 'x' })
    expect([t('—'), t('3 of 4 OF')]).toEqual(['—', '3 of 4 OF'])
    const long = `Saved ${'x'.repeat(1200)} rows`
    expect(t(long)).toBe(long)
    // a sign that the text does not have stays out
    expect(t('Saved ten rows')).toBe('Lignes  gardées')
  })
  it('the same text once, and the first one stays unless it is replaced', () => {
    const m = buildDict('fr', { 'Hello there': 'Bonjour' })
    expect(addTranslation(m, 'Hello there', 'Salut')).toBe(false)
    expect(addTranslation(m, 'Hello there', 'Salut', true)).toBe(true)
    expect(addTranslation(m, 'Hello there', 'Salut', true)).toBe(false)
    expect(addTranslation(m, 'Row {a} gone', 'Ligne {a}')).toBe(true)
    expect(addTranslation(m, 'Row {a} gone', 'Ligne {a}')).toBe(false)
    expect(addTranslation(m, '', 'x')).toBe(false)
    expect(addTranslation(m, 'Hello', null)).toBe(false)
  })
  it('an example, a list of parts, and a full stop in Hindi', () => {
    expect(screen('ar', { 'e.g.': 'مثال:' })('e.g. SH-1')).toBe('مثال: SH-1')
    const fr = screen('fr', { 'e.g.': 'par ex.', Flour: 'Farine', Open: 'Ouvert' })
    expect(fr('e.g. Flour')).toBe('par ex. Farine')
    expect(fr('Open / SH-1')).toBe('Ouvert / SH-1')
    expect(fr('SH-A / SH-B')).toBe('SH-A / SH-B')
    const hi = screen('hi' as Locale, { 'All good': 'सब ठीक' })
    expect([hi('All good.'), hi('All good:')]).toEqual(['सब ठीक।', 'सब ठीक:'])
  })
})
