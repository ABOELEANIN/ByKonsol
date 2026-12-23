// ENG-011: every server route reads what callers send through src/infra/http/input.ts.
import { Linter } from 'eslint'
import { describe, expect, it } from 'vitest'
import local from '../../scripts/eslint-local.mjs'
import {
  asSent,
  fields,
  flag,
  id,
  ifSent,
  listOf,
  NO_ID,
  numberIn,
  oneOf,
  rawText,
  readBody,
  readCookie,
  readQuery,
  text,
} from '@/infra/http/input'

const REAL = '3F2504E0-4f89-11d3-9a0c-0305e82c3301'
const post = (body: string) => new Request('http://localhost/api/x', { method: 'POST', body })

describe('one field', () => {
  it('text drops the spaces around it, rawText keeps them', () => {
    expect(text('  Nile \n')).toBe('Nile')
    expect(rawText(' pass word ')).toBe(' pass word ')
  })
  it('text accepts a number and nothing else that is not text', () => {
    expect(text(12)).toBe('12')
    for (const other of [null, undefined, true, NaN, Infinity, {}, ['a']]) expect(text(other)).toBe('')
  })
  it('id tells "not given" from "not an id"', () => {
    expect(id(REAL)).toBe(REAL)
    for (const none of [undefined, null, '']) expect(id(none)).toBe('')
    for (const bad of ['1', ' ', {}, [REAL], true, `${REAL},x`, "' or 1=1"]) expect(id(bad)).toBe(NO_ID)
  })
  it('flag accepts true and false only', () => {
    expect([true, false, 'false', 1, null, undefined].map(flag)).toEqual([true, false, null, null, null, null])
  })
  it('numberIn keeps the limits, and an empty field is not zero', () => {
    const port = numberIn(0, 65535)
    expect([0, '993', 65535].map(port)).toEqual([0, 993, 65535])
    for (const bad of [-1, 65536, '', ' ', null, undefined, 'x', NaN, Infinity, true, [5]]) expect(port(bad)).toBeNull()
  })
  it('oneOf accepts the exact words', () => {
    const kind = oneOf('PO', 'SO')
    expect(kind('SO')).toBe('SO')
    for (const bad of ['po', '', undefined, ['PO'], 'constructor']) expect(kind(bad)).toBeNull()
  })
  it('listOf reads every entry, and anything but a list is empty', () => {
    expect(listOf(text)([' a ', {}, 'b'])).toEqual(['a', '', 'b'])
    for (const bad of ['a', { length: 2 }, null, undefined]) expect(listOf(text)(bad)).toEqual([])
  })
  it('ifSent keeps "not sent" apart from "sent empty"', () => {
    expect(ifSent(text)(undefined)).toBeUndefined()
    expect(ifSent(text)('')).toBe('')
    expect(ifSent(text)(null)).toBe('')
  })
  it('asSent passes the value on', () => expect(asSent([1])).toEqual([1]))
})

describe('fields', () => {
  it('returns the named fields only', () => {
    expect(fields({ a: text })({ a: ' x ', is_admin: true })).toEqual({ a: 'x' })
  })
  it('reads anything but an object as one without fields', () => {
    for (const bad of [null, undefined, 'x', 1, [{ a: 'x' }]]) expect(fields({ a: text })(bad)).toEqual({ a: '' })
  })
  it('does not find a field that every object has', () => {
    expect(fields({ constructor: asSent, toString: asSent })({})).toEqual({
      constructor: undefined,
      toString: undefined,
    })
  })
  it('reads lists of objects', () => {
    expect(listOf(fields({ path: rawText }))([{ path: 'p' }, null])).toEqual([{ path: 'p' }, { path: '' }])
  })
})

describe('a request', () => {
  it('reads a body', async () => {
    expect(await readBody(post('{"n":"5","t":" x "}'), { n: numberIn(1, 9), t: text })).toEqual({ n: 5, t: 'x' })
  })
  it('reads a bad, wrong or too large body as empty', async () => {
    for (const bad of ['', '{bad', '[1]', '"x"']) expect(await readBody(post(bad), { t: text })).toEqual({ t: '' })
    const long = JSON.stringify({ t: 'x'.repeat(1_100_000) })
    expect(await readBody(post(long), { t: text })).toEqual({ t: '' })
    expect((await readBody(post(long), { t: text }, { large: true })).t).toHaveLength(1_100_000)
    expect(await readBody(post('{"t":"12345"}'), { t: text }, { max: 5 })).toEqual({ t: '' })
  })
  it('reads the page address', () => {
    const req = new Request('http://localhost/api/x?q=%20a%26b&q=second&other=1')
    expect(readQuery(req, { q: text, since: ifSent(text) })).toEqual({ q: 'a&b', since: undefined })
  })
  it('reads a cookie, also a broken one', () => {
    expect(readCookie('{"state":"s"}', { state: text })).toEqual({ state: 's' })
    for (const bad of [undefined, '', '{bad', '[]']) expect(readCookie(bad, { state: text })).toEqual({ state: '' })
  })
})

describe('the lint rule local/checked-input', () => {
  const found = (code: string) =>
    new Linter().verify(code, [{ plugins: { local }, rules: { 'local/checked-input': 'error' } }]).length
  it('refuses input that is read past the check', () => {
    for (const code of [
      "import { jsonBody } from '@/infra/http/body'",
      "import { asSent } from '@/infra/http/input'",
      'const b = await req.json()',
      'const f = await request.formData()',
      "const q = req.nextUrl.searchParams.get('q')",
      "const saved = JSON.parse(req.cookies.get('x').value)",
    ])
      expect(found(code), code).toBe(1)
  })
  it('accepts the shared readers and answers of other services', () => {
    for (const code of [
      "import { readBody, text } from '@/infra/http/input'",
      "const saved = readCookie(req.cookies.get('x')?.value, {})",
      'const j = await answer.json()',
    ])
      expect(found(code), code).toBe(0)
  })
})
