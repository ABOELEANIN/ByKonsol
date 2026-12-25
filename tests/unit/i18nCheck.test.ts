// The check behind `npm run i18n:check`: which texts of the code a person reads, and whether they have a translation
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { notShown } from '../../scripts/i18n/notShown.mjs'
import { textsOf } from '../../scripts/i18n/texts.mjs'
import { translator } from '../../scripts/i18n/words.mjs'

const dirs: string[] = []
afterEach(() => dirs.splice(0).forEach(d => rmSync(d, { recursive: true })))
/** The texts found in one file of source code */
const found = (code: string) => {
  const dir = mkdtempSync(join(tmpdir(), 'i18n-'))
  dirs.push(dir)
  writeFileSync(join(dir, 'Page.tsx'), code)
  return textsOf(dir).map((t: { text: string }) => t.text)
}

describe('the texts of the source code', () => {
  it('finds words, titles and messages, with a sign for each changing part', () => {
    const code = `export const Page = ({ n }: { n: string }) => (
      <button title="Send the form" className="wide" onClick={() => flash(\`Saved \${n} orders\`)}>PRESS HERE</button>)`
    expect(found(code).sort()).toEqual(['PRESS HERE', 'Saved {a} orders', 'Send the form'])
  })
  it('leaves codes, addresses and settings alone', () => {
    expect(
      found(`fetch('/api/orders', { method: 'POST' }); export const a = { color: '#fff', key: 'order_no' }`),
    ).toEqual([])
  })
})

describe('whether a text is translated', () => {
  const has = translator('fr', {
    Save: 'Enregistrer',
    Portal: 'Portal',
    'Saved {a} orders': '{a} commandes enregistrées',
    'To: {a}': 'À : {a}',
  })
  it('knows a word, a word that is the same in both languages, and a text with changing parts', () => {
    for (const text of ['Save', 'SAVE', 'Portal', 'Saved {a} orders', 'To: {a}'])
      expect([text, has(text)]).toEqual([text, true])
  })
  it('tells what is missing', () => {
    for (const text of ['Frobnicate', 'Removed {a} orders']) expect([text, has(text)]).toEqual([text, false])
  })
})

it('a text that nobody reads is on the list with its reason, also by its first words', () => {
  const list = notShown('not-shown.json')
  expect(list.isNotShown({ text: 'You are the assistant of a portal', at: ['app/api/x.ts:1'] })).toBe(true)
  expect(list.isNotShown({ text: 'Your order was saved', at: ['app/api/x.ts:1'] })).toBe(false)
  expect(list.leftOver()).not.toContain('You are …')
})

it('reads a word with its plural, and refuses a lone "s" behind a word', () => {
  expect(found(`export const P = ({ n }: { n: number }) => <b>{plural(n, 'STEP')}</b>`)).toEqual([
    '{a} STEP',
    '{a} STEPS',
  ])
  expect(found(`export const P = ({ n }: { n: number }) => <b>{n} step{n === 1 ? '' : 's'}</b>`)).toEqual([
    'step',
    `write plural() for the lone "s" of {n === 1 ? '' : 's'}`,
  ])
})
