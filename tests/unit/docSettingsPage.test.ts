// @vitest-environment jsdom
// Document settings as a person uses them: the page, the parts of a document type, the picture boxes and the copies.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client } = vi.hoisted(() => ({ client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import DocSettingsClient from '@/features/documents/components/DocSettingsClient'
import type { DocSettings } from '@/features/documents/lib/doc-letterhead'

type Asked = { value: { p_company: string; p_settings: DocSettings } }
let page: Awaited<ReturnType<typeof partOf>>
let server: ReturnType<typeof fakeDb>
const COS = [
  { id: 'nile', name: 'Nile' },
  { id: 'delta', name: 'Delta' },
]

async function open(settings: DocSettings = { paper: 'A4' }, given: Record<string, unknown> = {}, can_edit = true) {
  const got = (c: Asked) => ({ organization_id: c.value.p_company, can_edit, saved: true, settings, company: {} })
  server = fakeDb({
    'rpc.fn_doc_settings_companies': COS,
    'rpc.fn_doc_settings_get': got,
    'rpc.fn_doc_settings_save': got,
    ...given,
  })
  client.db = server.db
  page = await partOf(DocSettingsClient, {})
}
beforeEach(() => void vi.restoreAllMocks())
afterEach(() => page.leave())

/** The box with this label; `nth` when several parts have one of that name. */
const box = (label: string, nth = 0) => {
  const found = [...page.at.querySelectorAll('label')].filter(l => l.querySelector('span')?.textContent === label)[nth]
  const input = found?.querySelector<HTMLInputElement>('input,select')
  if (!input) throw new Error(`No box "${label}"`)
  input.id = 'chosen'
  return input
}
const fill = async (label: string, value: string, nth = 0) => {
  const input = box(label, nth)
  await page.type(value, '#chosen')
  input.id = ''
}
const saved = async () => {
  await page.press('SAVE')
  return (server.last('rpc.fn_doc_settings_save', 'call') as Asked['value']).p_settings
}

it('sets the page of all documents', async () => {
  await open()
  expect(page.button('SAVE')?.disabled).toBe(true)
  await fill('Paper size', 'A5')
  await fill('Orientation', 'landscape')
  await fill('Text direction', 'rtl')
  await fill('Main color', '#112233')
  await page.press('Page numbers at the bottom')
  await page.press('Print date and time')
  await page.press('Name of the person who printed')
  expect(page.text()).toContain('Not saved yet')
  expect(page.text()).toContain('210 × 148 mm')
  expect(await saved()).toMatchObject({
    paper: 'A5',
    orient: 'landscape',
    dir: 'rtl',
    accent: '#112233',
    pageNo: false,
    printDate: false,
    printedBy: false,
  })
  expect(page.text()).toContain('Document settings saved')
})

it('a minus sign or an empty box is no number yet, and leaves the angle as it is', async () => {
  await open({ watermark: { kind: 'text', text: 'COPY', angle: 35 } })
  await fill('Angle (degrees)', '')
  expect(box('Angle (degrees)').value).toBe('')
  expect(page.button('SAVE')?.disabled).toBe(true)
  await fill('Angle (degrees)', '-20')
  await fill('Size', '90')
  await fill('Strength', '30')
  await fill('Text', 'DRAFT')
  expect((await saved()).watermark).toMatchObject({ angle: -20, size: 90, opacity: 0.3, text: 'DRAFT' })
})

it('an empty number box shows the kept number again when the person leaves it', async () => {
  await open({ watermark: { kind: 'text', angle: 35 } })
  await fill('Angle (degrees)', '')
  await act(async () => void box('Angle (degrees)').dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
  expect(box('Angle (degrees)').value).toBe('35')
})

it('a new name goes to the document type it was typed for', async () => {
  await open()
  await page.press('+ ADD DOCUMENT TYPE')
  await fill('Name of the new document type', 'Gate pass')
  await page.press('ADD')
  await page.press('RENAME')
  await fill('New name', 'Exit pass')
  await fill('Settings for', '')
  expect(page.text()).not.toContain('New name')
  const kept = JSON.stringify(await saved())
  expect(kept).toContain('Gate pass')
  expect(kept).not.toContain('Exit pass')
})

it('a document type gets its own paper, title and watermark, and goes back to the default', async () => {
  await open()
  const [, type] = [...box('Settings for').querySelectorAll('option')].map(o => o.value)
  await fill('Settings for', type)
  expect(page.text()).toContain('PAGE OF THIS DOCUMENT TYPE')
  await fill('Paper size', 'A3')
  await fill('Orientation', 'landscape')
  await fill('Document title (leave empty for the standard name)', 'MY TITLE')
  expect((await saved()).types?.[type]).toMatchObject({ paper: 'A3', orient: 'landscape', title: 'MY TITLE' })
  await page.press('RESET TO ORGANIZATION DEFAULT')
  expect(page.button('RESET TO ORGANIZATION DEFAULT')).toBeUndefined()
  expect((await saved()).types?.[type]?.paper).toBeFalsy()
})

it('removing a document type asks first', async () => {
  await open()
  const [, type] = [...box('Settings for').querySelectorAll('option')].map(o => o.value)
  await fill('Settings for', type)
  const ask = vi.spyOn(window, 'confirm').mockReturnValue(false)
  await page.press('REMOVE')
  expect(box('Settings for').value).toBe(type)
  ask.mockReturnValue(true)
  await page.press('REMOVE')
  expect(box('Settings for').value).toBe('')
  expect([...box('Settings for').querySelectorAll('option')].map(o => o.value)).not.toContain(type)
})

it('changes that are not saved are only left behind after a question', async () => {
  await open()
  const ask = vi.spyOn(window, 'confirm').mockReturnValue(false)
  await fill('Orientation', 'landscape')
  await page.type('delta')
  expect(server.last('rpc.fn_doc_settings_get', 'call')).toEqual({ p_company: 'nile' })
  ask.mockReturnValue(true)
  await page.type('delta')
  expect(server.last('rpc.fn_doc_settings_get', 'call')).toEqual({ p_company: 'delta' })
  expect(box('Orientation').value).toBe('portrait')
})

it('copies the settings to the organizations that are ticked', async () => {
  await open()
  await page.press('COPY TO OTHER ORGANIZATIONS')
  expect(page.button('COPY')?.disabled).toBe(true)
  await page.press('Delta')
  await page.press('COPY')
  expect(server.last('rpc.fn_doc_settings_copy', 'call')).toEqual({ p_from: 'nile', p_to: ['delta'] })
  expect(page.text()).toContain('Settings copied')
})

it('somebody who may only look can change nothing', async () => {
  await open({}, {}, false)
  expect(page.text()).toContain('You can see these settings but not change them.')
  expect(page.at.querySelector('fieldset')?.disabled).toBe(true)
  expect(page.button('SAVE')).toBeUndefined()
})

it('says who may set up documents, and asks again when nothing could be read', async () => {
  await open({}, { 'rpc.fn_doc_settings_companies': { error: { message: 'No connection' } } })
  expect(page.text()).toContain('No connection')
  expect(page.text()).not.toContain('Only the Logistics Manager')
  server.answers['rpc.fn_doc_settings_companies'] = []
  await page.press('TRY AGAIN')
  expect(page.text()).toContain('Only the Logistics Manager of an organization can set up')
})

it('a blocked print window is told, and a wrong picture is refused', async () => {
  await open({ watermark: { kind: 'image' } })
  vi.spyOn(window, 'open').mockReturnValue(null)
  await page.press('PRINT TEST PAGE')
  expect(page.text()).toContain('Allow pop-ups for this site to print')
  const boxes = [...page.at.querySelectorAll<HTMLInputElement>('input[type=file]')]
  const last = boxes[boxes.length - 1]
  const give = (file: File) =>
    act(async () => {
      Object.defineProperty(last, 'files', { value: [file], configurable: true })
      last.dispatchEvent(new Event('change', { bubbles: true }))
      await new Promise(done => setTimeout(done, 30))
    })
  await give(new File(['x'], 'a.txt', { type: 'text/plain' }))
  expect(page.text()).toContain('Use a PNG, JPG, WEBP, GIF or SVG picture')
  await give(new File(['<svg xmlns="http://www.w3.org/2000/svg"/>'], 'a.svg', { type: 'image/svg+xml' }))
  expect((await saved()).watermark?.image).toMatch(/^data:image\/svg/)
})
