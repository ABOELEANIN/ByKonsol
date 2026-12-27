// The two reports of GUARANTEES & CLAIMS: temporary admission between two days, and the money of the claims per currency.
import { add } from '@/shared/lib/exact'
import { CLAIM_KINDS, labelIn, toReceive, undecided, type Claim } from './claims'

export type TadLot = {
  item_code: string
  description: string | null
  lot_no: string
  uom: string | null
  declaration_no: string | null
  opening: number
  received: number
  used: number
  released: number
  destroyed: number
  book: number
  /** Used in an export, but not covered by a letter of the Industrial Control Authority yet */
  waits?: number
  currency: string
  /** Null when the import line, its taxes or its rate are not known */
  suspended: number | null
  value: number | null
  deadline: string | null
}
export type TadGuarantee = {
  guarantee_no: string
  issuer: string | null
  currency: string
  amount: number
  used: number
  last_day: string | null
  expired: boolean
}
export type TadMoney = {
  currency: string
  suspended: number
  /** Lots with goods left but without an amount */
  unknown: number
  covered: number
  expired: number
  uncovered: number
}
export type TadReport = { from: string; to: string; lots: TadLot[]; guarantees: TadGuarantee[]; money: TadMoney[] }

/** One row per lot, for a spreadsheet */
export const tadFile = (r: TadReport) =>
  r.lots.map(l => ({
    ...{ FROM: r.from, TO: r.to, DECLARATION: l.declaration_no, CODE: l.item_code, NAME: l.description, LOT: l.lot_no },
    ...{ UNIT: l.uom, OPENING: l.opening, RECEIVED: l.received, USED: l.used, RELEASED: l.released },
    ...{
      DESTROYED: l.destroyed,
      LEFT: l.book,
      'WAITS FOR THE LETTER': l.waits ?? 0,
      'CUSTOMS VALUE': l.value,
      'SUSPENDED DUTY AND TAXES': l.suspended,
    },
    ...{ CURRENCY: l.currency, 'LAST DAY': l.deadline },
  }))

const NOT_SENT = ['DRAFT', 'REVIEW', 'READY']

/** Per kind and currency; a cancelled claim asks for nothing */
export function claimTotals(claims: Claim[]) {
  const rows = new Map<string, ReturnType<typeof row>>()
  const row = (kind: string, currency: string) => ({
    ...{ kind, currency, claimed: 0, notSent: 0, undecided: 0, approved: 0, refused: 0, received: 0 },
    ...{ writtenOff: 0, toReceive: 0 },
  })
  for (const c of claims.filter(x => x.status !== 'CANCELLED')) {
    const key = c.module + c.currency
    const at = rows.get(key) ?? row(labelIn(CLAIM_KINDS, c.module), c.currency)
    rows.set(key, at)
    const sent = !NOT_SENT.includes(c.status)
    at.claimed = add([at.claimed, c.claimed])
    at.notSent = add([at.notSent, sent ? 0 : c.claimed])
    at.undecided = add([at.undecided, sent ? undecided(c) : 0])
    at.approved = add([at.approved, c.approved])
    at.refused = add([at.refused, c.rejected])
    at.received = add([at.received, c.received])
    at.writtenOff = add([at.writtenOff, c.written_off])
    at.toReceive = add([at.toReceive, toReceive(c)])
  }
  return [...rows.values()].sort((a, b) => (a.kind + a.currency).localeCompare(b.kind + b.currency))
}
