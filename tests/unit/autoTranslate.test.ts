// @vitest-environment jsdom
// The words of a screen in the language of the person: in what is shown now, in what comes later, and back to English after it.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { NAMES_KEY } from '@/infra/cache/privateKeys'
import AutoTranslate from '@/infra/i18n/AutoTranslate'
import { partOf } from './support/part'

vi.mock('@/infra/i18n/name-source', () => ({ SB_URL: 'https://db.example', SB_KEY: 'public' }))
vi.mock('@/infra/i18n/dict', () => ({ loadBuiltinDict: async () => ({ Save: 'Guardar', Search: 'Buscar' }) }))

const settled = () => act(async () => void (await new Promise(done => setTimeout(done, 5))))
const opened = () => partOf(AutoTranslate, { locale: 'es' })
const asked: string[] = []
let database: Record<string, unknown>
const page = document.body.appendChild(document.createElement('main'))
const said = (what: string) => page.querySelector(what)?.textContent

beforeEach(() => {
  asked.length = 0
  database = {
    ver: 7,
    x: [
      { en: 'Quality', es: 'Calidad' },
      { en: 'No word yet', es: null },
    ],
  }
  vi.stubGlobal('fetch', async (url: string) => {
    const name = url.replace(/.*fn_name_translations_/, '').replace(/\?.*/, '')
    asked.push(name)
    return new Response(JSON.stringify(database[name]), { status: database[name] === undefined ? 500 : 200 })
  })
  page.innerHTML = `<b>Save</b><i>Quality</i><u translate="no">Save</u><code>Save</code>
    <input id="box" placeholder="Search" value="Save"><input id="send" type="submit" value="Save">`
})
afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

it('translates what is there and what comes later, never data or what a person typed, and gives it back', async () => {
  const part = await opened()
  await settled()
  expect([said('b'), said('i'), said('u'), said('code')]).toEqual(['Guardar', 'Calidad', 'Save', 'Save'])
  const input = (id: string) => page.querySelector<HTMLInputElement>(`#${id}`)!
  expect(input('box').placeholder).toBe('Buscar')
  expect(input('box').getAttribute('value')).toBe('Save')
  expect(input('send').getAttribute('value')).toBe('Guardar')

  page.insertAdjacentHTML('beforeend', '<em title="Search">Save</em>')
  page.querySelector('b')!.firstChild!.nodeValue = 'Search'
  input('box').setAttribute('value', 'Search')
  await settled()
  expect(said('em')).toBe('Guardar')
  expect(page.querySelector('em')?.title).toBe('Buscar')
  expect(said('b')).toBe('Buscar')
  expect(input('box').getAttribute('value')).toBe('Search')

  const question = vi.fn(() => true)
  await part.leave()
  window.confirm = question
  expect([said('b'), said('i'), said('em')]).toEqual(['Search', 'Quality', 'Save'])
  expect(input('send').getAttribute('value')).toBe('Save')
})

it('the yes/no window of the browser asks in the language of the person', async () => {
  const native = vi.fn(() => true)
  window.confirm = native
  const part = await opened()
  await settled()
  expect(window.confirm('Save\nPO-1')).toBe(true)
  expect(native).toHaveBeenLastCalledWith('Guardar\nPO-1')
  await part.leave()
  window.confirm('Save')
  expect(native).toHaveBeenLastCalledWith('Save')
})

it('keeps the names of the database in the browser and fetches them again only when they changed', async () => {
  let part = await opened()
  await settled()
  expect(asked).toEqual(['ver', 'x'])
  expect(JSON.parse(localStorage.getItem(NAMES_KEY) || '')).toMatchObject({ v: 7, rows: [{ en: 'Quality' }] })
  await part.leave()
  asked.length = 0
  part = await opened()
  await settled()
  expect(asked).toEqual(['ver'])
  expect(said('i')).toBe('Calidad')
  await part.leave()

  database = { ver: 8, x: [{ en: 'Quality', es: 'Control de calidad' }] }
  part = await opened()
  await settled()
  expect(said('i')).toBe('Control de calidad') // a correction also replaces what is already shown
  await part.leave()
})

it('a database that does not answer leaves the words that are built in', async () => {
  database = {}
  const part = await opened()
  await settled()
  expect([said('b'), said('i')]).toEqual(['Guardar', 'Quality'])
  expect(localStorage.getItem(NAMES_KEY)).toBeNull()
  await part.leave()
})
