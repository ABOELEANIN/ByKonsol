// @vitest-environment jsdom
// Extra months for a lot: which paper is asked for, and what is sent to the database.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client } = vi.hoisted(() => ({ client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import { Extensions } from '@/features/claims/components/Extensions'
import { extensionToSave, newExtension, type ExtensionsHome } from '@/features/claims/lib/extensions'
import { lotKey } from '@/features/claims/lib/returns'

const ROW: ExtensionsHome['extensions'][number] = {
  ...{ id: 5, item_code: 'YARN', lot_no: 'ICD-1/1', kind: 'DRAWBACK', months: 6, approved_on: '2026-12-01' },
  ...{ reference: 'Decree 12', undone: false, why: null },
}
const HOME: ExtensionsHome = {
  lots: [
    { item_code: 'YARN', lot_no: 'ICD-1/1', kind: 'DRAWBACK', left: 6, last_day: '2027-06-01' },
    { item_code: 'FLOUR', lot_no: 'ICD-2/1', kind: 'TEMPORARY_ADMISSION', left: 12, last_day: '2027-07-01' },
    { item_code: 'RICE', lot_no: 'ICD-3/1', kind: 'DRAWBACK', left: 0, last_day: '2027-08-01' },
  ],
  extensions: [ROW, { ...ROW, id: 4, lot_no: 'ICD-9/1', undone: true, why: 'wrong lot' }],
}

describe('extra months', () => {
  let page: Awaited<ReturnType<typeof partOf>> | null = null
  let server: ReturnType<typeof fakeDb>
  const flash = vi.fn()
  const after = vi.fn()
  afterEach(async () => {
    await page?.leave()
    page = null
    vi.clearAllMocks()
  })
  const open = async (answer: unknown = HOME) => {
    server = fakeDb({ 'rpc.fn_rcv_extensions': answer })
    client.db = server.db
    page = (await partOf(Extensions, { flash, after })) as typeof page
    return page!
  }
  const fill = async (heading: string, value: string) => {
    const box = [...page!.at.querySelectorAll('input,select')].find(b =>
      document.getElementById(b.getAttribute('aria-labelledby') || '')?.textContent?.startsWith(heading),
    )
    if (!box) throw new Error(`No box "${heading}"`)
    box.setAttribute('data-now', '')
    await page!.type(value, '[data-now]')
    box.removeAttribute('data-now')
  }

  it('asks for a decree for drawback and for an approval for temporary admission', async () => {
    const p = await open()
    await p.press('+ EXTRA MONTHS')
    expect(p.text()).not.toContain('ICD-3/1')
    await fill('LOT', lotKey(HOME.lots[1]!))
    expect(p.text()).toContain('The law allows 12 more months')
    await fill('APPROVAL OF CUSTOMS', 'A-1')
    await fill('LOT', lotKey(HOME.lots[0]!))
    await fill('MONTHS', '3')
    await fill('DECREE OF THE MINISTER OF FINANCE', 'Decree 14')
    await fill('DAY OF THE PAPER', '2026-12-20')
    server.answers['rpc.fn_rcv_extension_save'] = 6
    await p.press('SAVE')
    expect(server.last('rpc.fn_rcv_extension_save', 'call')).toEqual({
      p: { item_code: 'YARN', lot_no: 'ICD-1/1', months: '3', approved_on: '2026-12-20', reference: 'Decree 14' },
    })
    expect(after).toHaveBeenCalledOnce()
  })

  it('takes months back with a reason, and keeps the reason of those that were', async () => {
    const p = await open()
    expect(p.text()).toContain('wrong lot')
    await p.press('TAKE BACK')
    await p.type('typed twice', '[aria-label="Reason"]')
    await p.press('TAKE BACK')
    expect(server.last('rpc.fn_rcv_extension_undo', 'call')).toEqual({ p_id: 5, p_note: 'typed twice' })
  })

  it('says when there is nothing, and why a list cannot be read', async () => {
    let p = await open({ lots: [], extensions: [] })
    expect(p.text()).toContain('No extra months yet.')
    await p.leave()
    p = await open({ error: { message: 'Not allowed' } })
    expect(p.text()).toContain('Not allowed')
    expect(extensionToSave(newExtension, HOME)).toMatchObject({ item_code: '', lot_no: '' })
  })
})
