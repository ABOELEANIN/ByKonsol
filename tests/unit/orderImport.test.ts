// @vitest-environment jsdom
// Uploading orders: which file is read in which way, the preview, and what is said when it cannot be read or saved.
import { afterEach, expect, it, vi } from 'vitest'
import { useOrderImport } from '@/features/orders/hooks/useOrderImport'
import type { Db } from '@/infra/supabase/types'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'

const flash = vi.fn()
const said = () => flash.mock.lastCall
afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})
const file = (name: string, text: string) => new File([text], name)
const ROW = { order_no: 'PO-1', partner: 'Delta Mills', description: 'Yarn', quantity: 5, unit: 'KG' }

async function screen(answers: Record<string, unknown> = {}, bulk = true) {
  const fake = fakeDb(answers)
  const load = vi.fn(async () => {})
  const setBusy = vi.fn()
  const lists = { parties: [], incoterms: [], uoms: [] }
  const scope = { supabase: fake.db as unknown as Db, kind: 'PO' as const, company: 'nile', flash }
  const hook = await screenOf(() => useOrderImport({ ...scope, ...lists, bulk, load, setBusy }))
  return { ...hook, fake, load, setBusy }
}
const ai = (body: unknown, status = 200) => {
  const asked = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }))
  vi.stubGlobal('fetch', asked)
  return asked
}

it('a table asks for its columns; an empty one is told', async () => {
  const { now, does } = await screen()
  await does(h => h.readFile(file('orders.csv', 'Order,Item\nPO-1,Yarn\n')))
  expect(now.is.mapper).toMatchObject({
    fileName: 'orders.csv',
    rows: [
      ['Order', 'Item'],
      ['PO-1', 'Yarn'],
    ],
  })
  expect(now.is.reading).toBe('')
  await does(h => h.mapperDone({ orders: [] } as never))
  expect(now.is.mapper).toBeNull()
  expect(said()?.[0]).toContain('No order lines came out of that mapping')
  await does(h => h.readFile(file('empty.csv', '')))
  expect(said()).toEqual(['The file looks empty', false])
})

it('only the Logistics Manager uploads other files than the form', async () => {
  const { now, does } = await screen({}, false)
  await does(h => h.readFile(file('orders.csv', 'a,b\n1,2')))
  expect(said()?.[0]).toContain('Use the order form')
  expect(now.is.mapper).toBeNull()
})

it('any other text goes to the AI; its rows become a preview that can be corrected', async () => {
  const asked = ai({ rows: [ROW], notes: ['one table'] })
  const { now, does } = await screen()
  await does(h => h.readFile(file('mail.txt', 'please send 5 kg yarn')))
  expect(asked.mock.lastCall?.[0]).toBe('/api/orders/ai-import')
  expect(now.is.preview).toMatchObject({ ai: true, file: 'mail.txt', notes: ['one table'] })
  const order = now.is.preview!.orders[0]
  await does(h => h.editPreview(order.row, { number: 'PO-77' } as never))
  expect(now.is.preview!.orders[0]).toMatchObject({ number: 'PO-77' })
})

it('an AI that cannot read the file says why, also for a table', async () => {
  ai({ error: 'The AI is switched off' }, 503)
  const { now, does } = await screen()
  await does(h => h.readFile(file('mail.txt', 'please send 5 kg yarn')))
  expect(said()).toEqual(['The AI is switched off', false])
  await does(h => h.readFile(file('orders.csv', 'Order,Item\nPO-1,Yarn\n')))
  await does(h => h.mapperAi())
  expect(now.is.mapper).toBeNull()
  expect(now.is.reading).toBe('')
  expect(said()).toEqual(['The AI is switched off', false])
})

it('a file that is not what its name says is told, and the page is free again', async () => {
  const { now, does } = await screen()
  await does(h => h.readFile(file('orders.xlsx', 'no workbook')))
  expect(said()?.[0]).toMatch(/^Could not read that file: /)
  expect(now.is.reading).toBe('')
})
