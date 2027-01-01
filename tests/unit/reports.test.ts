// @vitest-environment jsdom
// Reports: the figures of a claim list, the rows of the files, and what comes on paper.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client } = vi.hoisted(() => ({ client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import { Reports } from '@/features/claims/components/Reports'
import type { Claim, Home } from '@/features/claims/lib/claims'
import { claimTotals, tadFile, type TadReport } from '@/features/claims/lib/reports'
import { paperHtml } from '@/features/documents/lib/paper'
import { checkFile, type Comparison } from '@/features/origin/lib/origin'

const claim = (part: Partial<Claim>) =>
  ({
    ...{ id: part.claim_no, module: 'DRW', currency: 'EGP', status: 'SUBMITTED', authority_ref: null },
    ...{ submitted_on: null, claimed: 0, approved: 0, rejected: 0, received: 0, written_off: 0, lines: [], ...part },
  }) as Claim
const CLAIMS = [
  claim({ claim_no: 'A', status: 'PART_APPROVED', claimed: 500, approved: 450, rejected: 50, received: 300 }),
  claim({ claim_no: 'B', status: 'SUBMITTED', claimed: 0.1 }),
  claim({ claim_no: 'C', status: 'DRAFT', claimed: 200.2 }),
  claim({ claim_no: 'D', status: 'CANCELLED', claimed: 999 }),
  claim({ claim_no: 'E', module: 'EDF', currency: 'USD', claimed: 7 }),
]
const REPORT: TadReport = {
  ...{ from: '2026-01-01', to: '2026-12-24' },
  lots: [
    {
      ...{ item_code: 'YARN', description: 'Cotton <yarn>', lot_no: 'T-1/1', uom: 'KG', declaration_no: 'T-1' },
      ...{ opening: 0, received: 1000, used: 850, released: 0, destroyed: 50, book: 100, currency: 'EGP' },
      ...{ suspended: 240.5, value: 5000, deadline: '2027-06-01' },
    },
    {
      ...{ item_code: 'DYE', description: null, lot_no: 'T-2/1', uom: 'KG', declaration_no: null, opening: 5 },
      ...{ received: 0, used: 0, released: 0, destroyed: 0, book: 5, currency: 'EGP' },
      ...{ suspended: null, value: null, deadline: null },
    },
  ],
  guarantees: [
    {
      ...{ guarantee_no: 'LG-1', issuer: 'Bank', currency: 'EGP', amount: 1000, used: 200, last_day: null },
      expired: false,
    },
  ],
  money: [{ currency: 'EGP', suspended: 240.5, unknown: 1, covered: 200, expired: 0, uncovered: 40.5 }],
}

describe('the money of the claims', () => {
  it('adds up per kind and currency, and leaves cancelled claims out', () => {
    const [duty, support] = claimTotals(CLAIMS)
    expect(duty).toMatchObject({ currency: 'EGP', claimed: 700.3, notSent: 200.2, undecided: 0.1, approved: 450 })
    expect(duty).toMatchObject({ refused: 50, received: 300, toReceive: 150 })
    expect(support).toMatchObject({ currency: 'USD', claimed: 7, undecided: 7 })
    // nothing gets lost between the columns
    expect(duty.claimed).toBeCloseTo(duty.notSent + duty.undecided + duty.approved + duty.refused)
  })
})

describe('the files', () => {
  it('says for each lot what is left, and leaves what is not known empty', () => {
    const [yarn, dye] = tadFile(REPORT)
    expect(yarn).toMatchObject({ LOT: 'T-1/1', LEFT: 100, 'SUSPENDED DUTY AND TAXES': 240.5, FROM: '2026-01-01' })
    expect(dye['SUSPENDED DUTY AND TAXES']).toBeNull()
  })

  it('gives every rule of a check a row, and an agreement without rules its reason', () => {
    const rule = { rule_code: 'R1', group_code: 'NON_ORIGINATING', rule_set: '*', measure: 'MAX_PCT' as const }
    const check: Comparison = {
      unknown: [],
      agreements: [
        {
          ...{ scheme_code: 'EUR', short: 'EU', name: 'EU', state: 'NOT_QUALIFIED' },
          rules: [{ ...rule, actual_pct: 50, threshold: 40, passed: false, provisional: false }],
        },
        { scheme_code: 'QIZ', short: null, name: 'QIZ', state: 'NOT_ASSESSED', why: 'No rule', rules: [] },
      ],
    }
    expect(checkFile({ CODE: 'SHIRT' }, check)).toMatchObject([
      { CODE: 'SHIRT', AGREEMENT: 'EU', RESULT: 'Rule not met', RULE: 'R1', ACTUAL: 50, LIMIT: 40, 'RULE MET': 'NO' },
      { CODE: 'SHIRT', AGREEMENT: 'QIZ', RESULT: 'Not assessed', WHY: 'No rule' },
    ])
  })
})

describe('on paper', () => {
  it('keeps tables and texts, escapes them, and leaves buttons and hidden parts out', () => {
    const at = document.createElement('div')
    at.innerHTML = `<table style="color:red"><tbody><tr><td colspan="2" style="text-align:end;color:red" onclick="x()">1 &lt; 2</td>
      <td><button>EDIT</button></td></tr></tbody></table><span hidden>secret</span><b>bold</b><a href="javascript:x()">link</a><input value="typed">`
    const html = paperHtml(at)
    expect(html).toContain('<td colspan="2" style="text-align:end;white-space:nowrap">1 &lt; 2</td>')
    expect(html).toContain('<table style="margin-bottom:14px">')
    expect(html).toContain('bold')
    expect(html).toContain('link')
    for (const gone of ['red', 'onclick', 'EDIT', 'secret', 'javascript', 'input']) expect(html).not.toContain(gone)
  })
})

describe('the tab REPORTS', () => {
  let server: ReturnType<typeof fakeDb>
  let part: Awaited<ReturnType<typeof partOf>>
  const flash = vi.fn()
  const paper = () => {
    const doc = { written: '', open: vi.fn(), close: vi.fn(), write: (h: string) => void (doc.written = h), images: [] }
    return { document: doc, close: vi.fn(), focus: vi.fn(), print: vi.fn() }
  }
  beforeEach(async () => {
    flash.mockClear()
    server = fakeDb({
      ...{ 'rpc.fn_tad_report': REPORT, 'rpc.fn_doc_settings_get': { settings: { header: { name: 'Nile Foods' } } } },
    })
    client.db = { ...server.db, auth: { getUser: async () => ({ data: { user: null } }) } }
    part = (await partOf(Reports, { home: { claims: CLAIMS } as Home, flash })) as typeof part
  })
  afterEach(async () => {
    vi.restoreAllMocks()
    await part.leave()
  })

  it('shows the goods between two days; other days take the answer away', async () => {
    await part.type('2026-01-01', 'input')
    await part.press('SHOW')
    expect(server.last('rpc.fn_tad_report', 'call')).toMatchObject({ p_from: '2026-01-01' })
    expect(part.text()).toContain('T-1/1')
    expect(part.text()).toContain('Lots without a value: 1')
    expect(part.text()).toContain('LG-1')
    await part.type('2026-02-01', 'input')
    expect(part.text()).not.toContain('T-1/1')
  })

  it('says why a report cannot be shown, and when there is nothing in it', async () => {
    server.answers['rpc.fn_tad_report'] = { error: { message: 'The last day cannot be in the future' } }
    await part.press('SHOW')
    expect(flash).toHaveBeenCalledWith('The last day cannot be in the future', false)
    server.answers['rpc.fn_tad_report'] = { ...REPORT, lots: [], guarantees: [], money: [] }
    await part.press('SHOW')
    expect(part.text()).toContain('No goods in temporary admission between these days.')
  })

  it('prints on the paper of the organization', async () => {
    const window2 = paper()
    vi.spyOn(window, 'open').mockReturnValue(window2 as unknown as Window)
    await part.press('PRINT')
    await vi.waitFor(() => expect(window2.document.written).toContain('Nile Foods'))
    expect(window2.document.written).toContain('Money of the claims')
    expect(window2.document.written).toContain('450.00')
    expect(window2.document.written).not.toContain('DOWNLOAD')
  })

  it('says so when the browser opens no window, and closes the window when the paper cannot be read', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    await part.press('PRINT')
    expect(flash).toHaveBeenCalledWith('Allow pop-ups for this site to print', false)
    const window2 = paper()
    open.mockReturnValue(window2 as unknown as Window)
    server.answers['rpc.fn_doc_settings_get'] = { error: { message: 'Not allowed' } }
    await part.press('PRINT')
    await vi.waitFor(() => expect(window2.close).toHaveBeenCalled())
    expect(flash).toHaveBeenCalledWith('Not allowed', false)
  })
})
