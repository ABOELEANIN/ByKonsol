import { gzipSync, gunzipSync } from 'node:zlib'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ExcelJS from 'exceljs'
import type { Db } from '@/infra/supabase/types'
import { convertOnServer } from '@/features/orders/data/convert'
import { isFormXlsx } from '@/features/orders/lib/importSheets'
import { sheetRows } from '@/shared/lib/sheet'

// Spreadsheets of an order upload: read in the browser, or by the server converter when they are big or old.
vi.mock('@/shared/lib/excel', async original => ({
  ...(await original<object>()),
  loadExcel: async () => ExcelJS,
}))
const COMPANY = 'c1'
const web = vi.fn()
const files = new Map<string, Uint8Array>()
let failing = ''
const box = {
  upload: async (path: string, blob: Blob) => {
    if (failing === 'upload') return { error: { message: 'too big' } }
    files.set(path, new Uint8Array(await blob.arrayBuffer()))
    return { error: null }
  },
  download: async (path: string) =>
    failing === 'download'
      ? { data: null, error: { message: 'gone' } }
      : { data: new Blob([files.get(path)! as BlobPart]), error: null },
  remove: async (paths: string[]) => (paths.forEach(p => files.delete(p)), { error: null }),
}
const db: object = {
  storage: { from: () => box },
  auth: { getSession: async () => ({ data: { session: { access_token: 'me' } } }) },
}
const said: string[] = []
const convert = () =>
  convertOnServer(new File(['old sheet'], 'a.xls'), 'xls', {
    supabase: db as Db,
    company: COMPANY,
    say: t => said.push(t),
  })

beforeEach(() => {
  files.clear()
  said.length = 0
  failing = ''
  web.mockReset()
  vi.stubGlobal('fetch', web)
})
afterEach(() => void vi.unstubAllGlobals())

it('the converter gets the packed file, gives the rows back, and nothing stays in the store', async () => {
  web.mockImplementation(async (_: string, init: RequestInit) => {
    const { path } = JSON.parse(String(init.body))
    expect(path).toMatch(/^c1\/[0-9a-f]{32}\.xls\.gz$/)
    expect(gunzipSync(files.get(path)!).toString()).toBe('old sheet')
    files.delete(path) // the converter removes what it has read
    files.set('c1/out.csv.gz', gzipSync('NO,ITEM\n1,"Tea, green"\n'))
    return new Response(JSON.stringify({ csv_path: 'c1/out.csv.gz', rows: 1500, at_row_limit: true }))
  })
  expect(await convert()).toEqual({
    rows: [
      ['NO', 'ITEM'],
      ['1', 'Tea, green'],
    ],
    atLimit: true,
  })
  expect(files.size).toBe(0)
  expect(said.at(-1)).toBe('Reading 1,500 rows…')
})

it.each([
  ['upload', null, 'Upload failed: too big'],
  ['', new Response('{"error":"Not a spreadsheet"}', { status: 400 }), 'Not a spreadsheet'],
  ['', new Response('<html>', { status: 504 }), 'The converter answered 504'],
  ['', null, 'The converter did not answer'],
  ['download', new Response('{"csv_path":"c1/out"}'), 'The converted file could not be downloaded'],
])('a failure is told and leaves no file: %s', async (step, answer, why) => {
  failing = step
  if (answer) web.mockResolvedValue(answer)
  else web.mockRejectedValue(new TypeError('Failed to fetch'))
  await expect(convert()).rejects.toThrow(why)
  if (step !== 'download') expect(files.size).toBe(0)
})

async function book(...sheets: [string, (string | number | null)[][]][]) {
  const wb = new ExcelJS.Workbook()
  for (const [name, rows] of sheets) wb.addWorksheet(name).addRows(rows)
  return new File([(await wb.xlsx.writeBuffer()) as BlobPart], 'a.xlsx')
}

it("the portal's own form is known by its two sheets", async () => {
  expect(await isFormXlsx(await book(['Header', []], ['DETAIL', []]))).toBe(true)
  expect(await isFormXlsx(await book(['Header', []], ['Lines', []]))).toBe(false)
})

it('the rows come from the largest sheet; an empty cell keeps its place', async () => {
  const f = await book(
    ['Notes', [['x']]],
    [
      'Orders',
      [
        [' NO ', null, 'QTY'],
        ['1', null, 5],
      ],
    ],
  )
  expect(await sheetRows(f)).toEqual([
    ['NO', '', 'QTY'],
    ['1', '', '5'],
  ])
})
