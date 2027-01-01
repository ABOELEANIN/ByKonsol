// The check behind `npm run i18n:check`: which texts of the code a person reads, and whether they have a translation
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { sentences } from '../../scripts/i18n/dbTexts.mjs'
import { notShown } from '../../scripts/i18n/notShown.mjs'
import { textsOf } from '../../scripts/i18n/texts.mjs'
import { halfTranslated, translator } from '../../scripts/i18n/words.mjs'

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

it('reads words that stand in a setting, a list that is put together, a short note and a question', () => {
  const code = `export const P = ({ a, no, same }: { a: () => void; no: string; same: boolean }) => (
    <Card right={<Btn onClick={() => done(\`\${no} saved\`)}>EDIT THIS</Btn>} top={8}
      note={[no, same && 'Same customer'].filter(Boolean).join(' · ')}
      onClose={() => ['OPEN', 'HELD'].includes(no) || confirm(\`Delete \${no}?\`)} />)`
  expect(found(code).sort()).toEqual(['Delete {a}?', 'EDIT THIS', 'Same customer', '{a} saved'].sort())
})

it('reads a sentence that stands alone in a function of the database', () => {
  const body = `perform tell('Papers to check', v_no); raise exception 'Not allowed here';
    v := 'Order ' || no; if x like 'Part of %' then y := 'OPEN'; end if;`
  expect(sentences(body)).toEqual(['Papers to check'])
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

it('tells which English words stay in a text of which only the start is translated', () => {
  const left = halfTranslated({ 'Added {a}': 'تمت إضافة {a}', 'Part of the price': 'جزء من السعر', 'e.g': 'مثال' })
  expect(left('Added to the cost')).toBe('to the cost')
  expect(left('ADDED TO THE COST')).toBeNull() // capitals count: nothing of it is translated, translator() reports it
  expect(left('e.g. Book the freight')).toBe('Book the freight')
  for (const text of ['Added {a}', 'Part of the price']) expect([text, left(text)]).toEqual([text, null])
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
