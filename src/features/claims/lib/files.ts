// The rows of the files that DOWNLOAD saves, for the bank, the authority or a spreadsheet.
import {
  CLAIM_KINDS,
  GUARANTEE_KINDS,
  labelIn,
  SCHEMES,
  STATUSES,
  toReceive,
  undecided,
  type Claim,
  type Guarantee,
} from './claims'

const cents = (n: number) => Math.round(n * 100) / 100

/** One row per claim, with its money */
export const claimsFile = (claims: Claim[]) =>
  claims.map(c => ({
    ...{ CLAIM: c.claim_no, KIND: labelIn(CLAIM_KINDS, c.module), PROGRAMME: c.programme, AUTHORITY: c.authority },
    ...{ 'NUMBER OF THE AUTHORITY': c.authority_ref, STATUS: labelIn(STATUSES, c.status), CURRENCY: c.currency },
    ...{ CLAIMED: c.claimed, UNDECIDED: cents(undecided(c)), APPROVED: c.approved, REFUSED: c.rejected },
    ...{ RECEIVED: c.received, 'WRITTEN OFF': c.written_off, 'TO RECEIVE': cents(toReceive(c)) },
    ...{ SENT: c.submitted_on, 'NEXT DAY': c.due_on, LINES: c.lines.length },
  }))

/** One row per declaration line of one claim, as an authority asks for it */
export const claimFile = (c: Claim) =>
  c.lines.map(l => ({
    ...{ CLAIM: c.claim_no, PROGRAMME: c.programme, DECLARATION: l.declaration_no, LINE: l.line_no },
    ...{ CODE: l.item_code, NAME: l.description, 'VALUE CLAIMED': l.basis, 'RATE %': l.rate_pct },
    ...{ AMOUNT: l.amount, CURRENCY: c.currency },
  }))

export const guaranteesFile = (list: Guarantee[]) =>
  list.map(g => ({
    ...{ GUARANTEE: g.guarantee_no, KIND: labelIn(GUARANTEE_KINDS, g.kind), 'GIVEN BY': g.issuer },
    ...{ FOR: labelIn(SCHEMES, g.scheme), CURRENCY: g.currency, AMOUNT: g.amount, 'IN USE': g.used },
    ...{ FREE: cents(g.amount - g.used), 'FIRST DAY': g.issued_on, 'LAST DAY': g.last_day, NOTE: g.note },
  }))
