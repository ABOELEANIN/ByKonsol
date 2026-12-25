// The rows of the files that DOWNLOAD saves, for the bank, the authority or a spreadsheet.
import { minus } from '@/shared/lib/exact'
import {
  CLAIM_KINDS,
  EVIDENCE,
  GUARANTEE_KINDS,
  labelIn,
  MODULES,
  SCHEMES,
  STATUSES,
  toReceive,
  undecided,
  type Claim,
  type Guarantee,
  type Source,
} from './claims'

/** One row per claim, with its money */
export const claimsFile = (claims: Claim[]) =>
  claims.map(c => ({
    ...{ CLAIM: c.claim_no, KIND: labelIn(CLAIM_KINDS, c.module), PROGRAMME: c.programme, AUTHORITY: c.authority },
    ...{ 'NUMBER OF THE AUTHORITY': c.authority_ref, STATUS: labelIn(STATUSES, c.status), CURRENCY: c.currency },
    ...{ CLAIMED: c.claimed, UNDECIDED: undecided(c), APPROVED: c.approved, REFUSED: c.rejected },
    ...{ RECEIVED: c.received, RECOGNISED: c.recognised, 'WRITTEN OFF': c.written_off, 'TO RECEIVE': toReceive(c) },
    ...{ SENT: c.submitted_on, 'NEXT DAY': c.due_on, LINES: c.lines.length },
  }))

/** One row per declaration line of one claim, as an authority asks for it */
export const claimFile = (c: Claim) =>
  c.lines.map(l => ({
    ...{ CLAIM: c.claim_no, PROGRAMME: c.programme, DECLARATION: l.declaration_no, LINE: l.line_no },
    ...{ CODE: l.item_code, NAME: l.description, 'VALUE CLAIMED': l.basis, 'RATE %': l.rate_pct },
    ...{ ADDED: l.addition, 'TAKEN OFF': l.deduction, 'RULE FOR IT': l.adjust_rule },
    ...{ AMOUNT: l.amount, CURRENCY: c.currency },
  }))

export const guaranteesFile = (list: Guarantee[]) =>
  list.map(g => ({
    ...{ GUARANTEE: g.guarantee_no, KIND: labelIn(GUARANTEE_KINDS, g.kind), 'GIVEN BY': g.issuer },
    ...{ FOR: labelIn(SCHEMES, g.scheme), CURRENCY: g.currency, AMOUNT: g.amount, 'IN USE': g.used },
    ...{ FREE: minus(g.amount, [g.used]), 'FIRST DAY': g.issued_on, 'LAST DAY': g.last_day, NOTE: g.note },
  }))

/** The sources of one module, or the ones that wait for a person */
export const sourcesToShow = (list: Source[], shown: string) =>
  list.filter(s => !shown || (shown === 'OPEN' ? !s.verified_on : s.module === shown))

/** One row per source, with room for the answer of the person who compares it with the law */
export const sourcesFile = (list: Source[]) =>
  list.map(s => ({
    ...{ FOR: labelIn(MODULES, s.module), AUTHORITY: s.authority, LAW: s.regulation, ARTICLE: s.article },
    ...{ 'WHAT IT SAYS': s.says, LINK: s.url, 'WHERE FROM': labelIn(EVIDENCE, s.evidence), NOTE: s.note },
    ...{ CONFIRMED: s.verified_on, 'RIGHT OR WRONG': '', REMARK: '' },
  }))
