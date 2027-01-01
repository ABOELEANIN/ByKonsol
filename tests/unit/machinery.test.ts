// @vitest-environment jsdom
// Machinery released temporarily: what is shown, and what is sent to the database.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client } = vi.hoisted(() => ({ client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import { Machinery } from '@/features/claims/components/Machinery'
import {
  chargeForm,
  machinesFile,
  moveFields,
  openCharge,
  waysOut,
  type Machine,
  type MachinesHome,
} from '@/features/claims/lib/machines'

const PRESS: Machine = {
  ...{ id: 'm1', name: 'Press', kind: 'GENERAL', line_id: 'l1', declaration_no: 'ICD-1', line_no: 1 },
  ...{ released_on: '2026-01-10', duty: 1000, currency: 'EGP', months: 12, month_pct: 2, year_pct: 20 },
  ...{ share_pct: 20, charge: 200, paid: 50, left_how: null, left_on: null, left_ref: null, note: 'Hall 2' },
  ...{
    regime: 'TEMP_IMPORT',
    serial_no: 'SN-1',
    asset_code: 'A-7',
    permit_no: 'P-1',
    purpose: null,
    allowed_place: null,
    approved_until: '2026-06-30',
  },
  until: '2026-09-30',
  ...{ units: 1, uom: 'PCS', place: null, missing: false, moves: [], guarantees: [] },
  extensions: [
    {
      ...{ id: 8, until_day: '2026-09-30', permit_no: 'P-2', decided_on: '2026-06-01', note: 'first', by: 'Mona' },
      undone_why: null,
    },
    {
      ...{ id: 9, until_day: '2026-12-30', permit_no: 'P-3', decided_on: '2026-07-01', note: null, by: null },
      undone_why: 'wrong permit',
    },
  ],
  payments: [
    { id: 5, paid_on: '2026-02-01', amount: 50, receipt: 'R-1', undone_why: null, by: 'Mona' },
    { id: 6, paid_on: '2026-02-02', amount: 9, receipt: 'R-2', undone_why: 'typed twice', by: null },
  ],
}
const TURBINE: Machine = {
  ...{ ...PRESS, id: 'm2', name: 'Turbine', kind: 'RENEWABLE', declaration_no: null, duty: null, charge: null },
  ...{ share_pct: null, months: null, paid: 0, note: null, payments: [], extensions: [] },
  ...{ serial_no: null, asset_code: null, permit_no: null, approved_until: null, until: null },
  ...{ left_how: 'RE_EXPORTED', left_on: '2026-05-01', left_ref: 'E-1' },
}
const HOME: MachinesHome = {
  ...{ on: true, by_declaration: false, unconfirmed: true, machines: [PRESS, TURBINE], balance: [] },
  lines: [
    {
      ...{ line_id: 'l9', declaration_no: 'ICD-9', line_no: 2, description: 'Loom', released_on: '2026-03-03' },
      ...{ uom: 'PCS', left: 3 },
    },
  ],
}

describe('machinery released temporarily', () => {
  let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
  let server: ReturnType<typeof fakeDb>
  const flash = vi.fn()
  afterEach(async () => {
    await page.leave()
    vi.clearAllMocks()
  })
  const open = async (home: unknown = HOME) => {
    server = fakeDb({ 'rpc.fn_tad_machines': home })
    client.db = server.db
    page = await partOf(Machinery, { flash })
  }
  const sent = (fn: string) => server.last(`rpc.${fn}`, 'call')
  const rows = () => [...page.at.querySelectorAll('tr')].map(r => r.textContent)

  it('tells the charge, what was paid and what is open; an unknown charge is never 0', async () => {
    await open()
    expect(rows()[1]).toContain('1220 %200.0050.00150.00 EGP')
    expect(rows()[1]).toContain('In the country')
    expect(rows()[2]).toContain('Exported again2026-05-01 · E-1')
    expect(rows()[2]).toContain('———0.00— EGP')
    expect(page.text()).toContain('The rates come from a law that nobody confirmed yet.')
    expect(openCharge({ charge: 0.3, paid: 0.1 })).toBe(0.2)
    expect(machinesFile([PRESS, TURBINE]).map(x => x.OPEN)).toEqual([150, null])
  })

  it('a new machine is an import line with a name and a kind', async () => {
    await open()
    await page.press('+ NEW MACHINE')
    expect(page.text()).not.toContain('HOW IT LEFT')
    await page.fill('IMPORT LINE', 'l9')
    await page.fill('NAME', 'Loom 1')
    await page.fill('KIND', 'RENEWABLE')
    await page.fill('PIECES', '2')
    await page.fill('SERIAL NUMBER', 'SN-9')
    await page.fill('PERMIT HOLDS UNTIL', '2027-01-01')
    server.answers['rpc.fn_tad_machine_save'] = { error: { message: 'This import line is already in the list' } }
    await page.press('SAVE')
    expect(flash).toHaveBeenLastCalledWith('This import line is already in the list', false)
    server.answers['rpc.fn_tad_machine_save'] = 'm3'
    await page.press('SAVE')
    expect(sent('fn_tad_machine_save')).toMatchObject({
      p: {
        id: '',
        line_id: 'l9',
        name: 'Loom 1',
        kind: 'RENEWABLE',
        units: '2',
        serial_no: 'SN-9',
        approved_until: '2027-01-01',
      },
    })
    expect(flash).toHaveBeenLastCalledWith('Saved', true)
  })

  it('records how it left', async () => {
    await open()
    await page.press('EDIT')
    await page.fill('HOW IT LEFT', 'FINAL_RELEASE')
    await page.fill('LEFT ON', '2026-12-01')
    await page.fill('CUSTOMS DECLARATION', 'D-3')
    await page.press('SAVE')
    expect(sent('fn_tad_machine_save')).toMatchObject({
      p: { id: 'm1', left_how: 'FINAL_RELEASE', left_on: '2026-12-01', left_ref: 'D-3', note: 'Hall 2' },
    })
  })

  it('where a machine is: moves, a loss, and the pieces of the import line that add up', async () => {
    const lost: Machine = {
      ...{
        ...PRESS,
        id: 'm3',
        name: 'Loom',
        regime: 'FREE_ZONE',
        charge: null,
        missing: true,
        place: 'Hall 1',
        units: 2,
      },
      guarantees: [{ no: 'G-1', issuer: 'Bank' }],
      moves: [
        {
          ...{ id: 2, kind: 'MISSING', place: null, happened_on: '2026-12-02' },
          paper_no: null,
          note: 'Gone',
          by: null,
        },
        {
          ...{ id: 1, kind: 'MOVED', place: 'Hall 1', happened_on: '2026-12-01' },
          paper_no: 'MV-1',
          note: null,
          by: 'Mona',
        },
      ],
    }
    const line = { declaration_no: 'ICD-1', line_no: 1, regime: 'FREE_ZONE', uom: 'PCS' }
    const balance = [{ ...line, declared: 4, listed: 3, here: 1, missing: 2, re_exported: 0, released: 0, disposed: 0 }]
    await open({ ...HOME, by_declaration: true, machines: [lost], balance })
    expect(rows()[1]).toContain('Missing')
    expect(rows()[1]).toContain('Hall 1')
    expect(page.text()).toContain('ICD-1 / 14 PCS3 PCS1 PCS2 PCS0 PCS0 PCS0 PCS')
    await page.press('OPEN')
    expect(page.text()).toContain('Guarantees of the import: G-1 · Bank')
    expect(page.text()).toContain('Moved')
    // a zone charges nothing by the month, so nothing is said to be unknown
    expect(page.text()).not.toContain('The charge is unknown')
    await page.press('WHERE IT IS')
    await page.fill('PLACE', 'Hall 2')
    await page.fill('NUMBER OF THE PAPER', 'MV-2')
    await page.press('SAVE')
    expect(sent('fn_tad_machine_move')).toMatchObject({
      p: { machine_id: 'm3', kind: 'FOUND', place: 'Hall 2', paper_no: 'MV-2' },
    })
    expect(moveFields(true)[0].options?.map(o => o.value)).toEqual(['FOUND'])
    expect(moveFields(false)[0].options?.map(o => o.value)).toEqual(['MOVED', 'COUNTED', 'MISSING'])
    expect(moveFields(false)[2].when?.({ kind: 'MISSING' })).toBe(false)
  })

  it('a release for good has its own page once declarations name their sources', () => {
    expect(waysOut(true, '').map(w => w.value)).toEqual(['RE_EXPORTED', 'DISPOSED'])
    expect(waysOut(true, 'FINAL_RELEASE')).toHaveLength(3)
    expect(waysOut(false, '')).toHaveLength(3)
  })

  it('tells by when a machine has to leave, and records a longer stay with its paper', async () => {
    await open()
    expect(rows()[1]).toContain('Has to leave by 2026-09-30')
    expect(rows()[1]).toContain('SN-1 · A-7')
    await page.press('OPEN')
    expect(page.text()).toContain('wrong permit')
    await page.press('LONGER STAY')
    await page.fill('NEW LAST DAY', '2027-03-31')
    await page.fill('NUMBER OF THE APPROVAL', 'P-4')
    await page.press('SAVE')
    expect(sent('fn_tad_extension_save')).toMatchObject({
      p: { machine_id: 'm1', until_day: '2027-03-31', permit_no: 'P-4' },
    })
    await page.press('TAKE BACK')
    await page.type('wrong day', '[aria-label="Reason"]')
    await page.press('TAKE BACK')
    expect(sent('fn_tad_extension_undo')).toEqual({ p_id: 8, p_note: 'wrong day' })
  })

  it('a payment starts with what is open and needs its receipt; one can be taken back with a reason', async () => {
    await open({ ...HOME, machines: [{ ...PRESS, extensions: [] }] })
    await page.press('RECORD PAYMENT')
    expect(page.box('AMOUNT').value).toBe('150')
    await page.fill('DAY', '2026-12-20')
    await page.fill('AMOUNT', '140')
    await page.fill('CUSTOMS RECEIPT', 'R-3')
    await page.press('SAVE')
    expect(sent('fn_tad_payment_save')).toEqual({
      p: { machine_id: 'm1', paid_on: '2026-12-20', amount: '140', receipt: 'R-3' },
    })
    expect(chargeForm(TURBINE, '2026-12-24').amount).toBe('')
    await page.press('OPEN')
    expect(page.text()).toContain('Taken back: typed twice')
    await page.press('TAKE BACK')
    await page.type('wrong receipt', '[aria-label="Reason"]')
    await page.press('TAKE BACK')
    expect(sent('fn_tad_payment_undo')).toEqual({ p_id: 5, p_note: 'wrong receipt' })
  })

  it('a machine without payments can be taken out; the page says why its charge is unknown', async () => {
    await open({ ...HOME, machines: [TURBINE] })
    await page.press('OPEN')
    expect(page.text()).toContain('The charge is unknown')
    expect(page.text()).toContain('No charge was paid yet.')
    await page.press('TAKE OUT')
    await page.type('wrong line', '[aria-label="Reason"]')
    await page.press('TAKE OUT')
    expect(sent('fn_tad_machine_remove')).toEqual({ p_id: 'm2', p_note: 'wrong line' })
    await page.press('CLOSE')
    expect(page.text()).not.toContain('The charge is unknown')
  })

  it('says why nothing can be shown, and what to switch on first', async () => {
    await open({ error: { message: 'Not allowed' } })
    expect(page.text()).toContain('Not allowed')
    server.answers['rpc.fn_tad_machines'] = { on: false, machines: [], balance: [], lines: [], unconfirmed: false }
    await page.press('TRY AGAIN')
    expect(page.text()).toContain('No machinery yet.')
    expect(page.text()).toContain(
      'Switch on Temporary admission, Temporary release, Free zones or Economic zones in Settings',
    )
    expect(page.button('+ NEW MACHINE')).toBeUndefined()
  })
})
