import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Db } from '@/infra/supabase/types'
import { convertOnServer } from '@/features/orders/data/convert'
import { isFormXlsx } from '@/features/orders/lib/importSheets'
import { sheetRows } from '@/shared/lib/sheet'
import { fakeDb } from './support/fakeDb'

afterEach(() => vi.unstubAllGlobals())

describe('an old or big spreadsheet goes to the server and back', () => {
  const file = new File(['old'], 'orders.xls')
  const zipped = async (text: string) =>
    new Response(new Response(text).body!.pipeThrough(new CompressionStream('gzip'))).blob()
  const run = (answers: Record<string, unknown>) => {
    const { db, calls } = fakeDb(answers)
    Object.assign(db.auth, { getSession: async () => ({ data: { session: { access_token: 'mine' } } }) })
    const removed = () =>
      calls.filter(c => c.on === 'storage' && c.verb === 'remove').flatMap(c => (c.value as string[][])[0])
    const uploaded = () => (calls.find(c => c.on === 'storage' && c.verb === 'upload')?.value as string[])?.[0]
    return {
      done: convertOnServer(file, 'xls', { supabase: db as unknown as Db, company: 'nile', say: () => {} }),
      removed,
      uploaded,
    }
  }

  it('gives the rows and leaves no file behind', async () => {
    const fetched = vi.fn(async () => Response.json({ csv_path: 'nile/out.csv.gz', rows: 2, at_row_limit: true }))
    vi.stubGlobal('fetch', fetched)
    const r = run({ 'storage.upload': {}, 'storage.download': await zipped('Order,Qty\nPO-1,"1,5"') })
    expect(await r.done).toEqual({
      rows: [
        ['Order', 'Qty'],
        ['PO-1', '1,5'],
      ],
      atLimit: true,
    })
    expect(r.uploaded()).toMatch(/^nile\/[0-9a-f]{32}\.xls\.gz$/)
    expect(fetched).toHaveBeenCalledWith(
      '/api/xls2csv',
      expect.objectContaining({
        body: JSON.stringify({ path: r.uploaded() }),
        headers: expect.objectContaining({ Authorization: 'Bearer mine' }),
      }),
    )
    expect(r.removed()).toEqual(['nile/out.csv.gz'])
  })

  it('takes the uploaded file away again when the converter refuses it, and says why', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ error: 'This file has a password' }, { status: 422 }))
    const r = run({ 'storage.upload': {} })
    await expect(r.done).rejects.toThrow('This file has a password')
    expect(r.removed()).toEqual([r.uploaded()])
  })

  it('asks the converter for nothing when the upload is refused', async () => {
    const fetched = vi.fn()
    vi.stubGlobal('fetch', fetched)
    await expect(run({ 'storage.upload': { error: { message: 'not allowed' } } }).done).rejects.toThrow(
      'Upload failed: not allowed',
    )
    expect(fetched).not.toHaveBeenCalled()
  })
})

describe('a spreadsheet in the browser', () => {
  const book = async (sheets: Record<string, unknown[][]>) => {
    const { default: ExcelJS } = await import('exceljs')
    const wb = new ExcelJS.Workbook()
    for (const [name, rows] of Object.entries(sheets)) wb.addWorksheet(name).addRows(rows)
    return new File([await wb.xlsx.writeBuffer()], 'x.xlsx')
  }
  it('knows the form of the portal by its two tabs', async () => {
    expect(await isFormXlsx(await book({ Header: [['a']], Detail: [['b']] }))).toBe(true)
    expect(await isFormXlsx(await book({ Header: [['a']], Report: [['b']] }))).toBe(false)
  })
  it('takes the largest sheet, without its empty rows', async () => {
    const f = await book({
      Cover: [['Report of December']],
      Lines: [['Order', 'Qty'], [], [' PO-1 ', 5], ['PO-2', null, 'late']],
    })
    expect(await sheetRows(f)).toEqual([
      ['Order', 'Qty'],
      ['PO-1', '5'],
      ['PO-2', '', 'late'],
    ])
  })
})
