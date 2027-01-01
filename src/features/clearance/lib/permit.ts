// The permit of the zone authority (docs/adr/0084): the first paper of every transaction with a zone, and what is declared after it.
import type { Values } from '@/features/customs/fields'

/** One line of the lists of the zone authorities: customs procedure, customs process, declaration procedure */
export type Procedure = {
  no: number
  procedure: string
  process: string
  name: string
  /** What is declared on the permit: nothing for goods that are only stored; empty while the customs broker has not said it */
  declares: ('ICD' | 'ECD')[] | null
  temporary: boolean
  /** It fits the places of this file */
  fits: boolean
}
export type Permit = {
  now: {
    procedure: number
    authority: string
    no: string
    issued_on: string
    valid_until: string | null
    paper: string | null
    by: string | null
    late: boolean
  } | null
  /** The authority that is proposed */
  authority: string
  procedures: Procedure[]
}

/** A transfer between two zones (docs/adr/0104): the approvals it needs, in their order */
export type TransferStep = {
  zone: 'FREE_ZONE' | 'ECONOMIC_ZONE'
  what: 'LEAVE' | 'ENTER' | 'MOVE'
  /** The authority that is proposed */
  authority: string
  approval: {
    id: string
    no: string
    authority: string
    granted_on: string
    valid_until: string | null
    paper: string | null
    late: boolean
  } | null
}
export type Transfer = { kind: string; steps: TransferStep[] }
export const TRANSFERS: Record<string, string> = {
  INTER_ZONE: 'Transfer between two free zones',
  AUTHORIZED: 'Transfer between two economic zones',
  FREE_TO_ECONOMIC: 'Transfer from a free zone to an economic zone',
  ECONOMIC_TO_FREE: 'Transfer from an economic zone to a free zone',
}
export const STEPS: Record<string, string> = {
  FREE_ZONE_MOVE: 'Approval of the free zone authority',
  ECONOMIC_ZONE_MOVE: 'Approval of the economic zone authority',
  FREE_ZONE_LEAVE: 'The goods leave the free zone',
  FREE_ZONE_ENTER: 'The goods enter the free zone',
  ECONOMIC_ZONE_LEAVE: 'The goods leave the economic zone',
  ECONOMIC_ZONE_ENTER: 'The goods enter the economic zone',
}
/** The boxes of one approval as they open */
export const approvalForm = ({ approval: a, authority }: TransferStep) => {
  if (!a) return { authority, no: '', granted_on: '', valid_until: '', paper: '' }
  return {
    ...{ authority: a.authority, no: a.no, granted_on: a.granted_on },
    ...{ valid_until: a.valid_until ?? '', paper: a.paper ?? '' },
  }
}
export type ApprovalForm = ReturnType<typeof approvalForm>
/** The zone that the goods leave approves before the zone that they enter */
export const waitsForFirst = (t: Transfer, at: number) => at > 0 && !t.steps[at - 1].approval

export const PROCEDURES: Record<string, string> = {
  IMPORT: 'Import into the zone',
  EXPORT: 'Export from the zone',
  HANDLING: 'Handling',
  STORAGE: 'Storage',
  EXCHANGE: 'Exchange',
}

const chosen = (p: Procedure | undefined): Values => ({
  ...{ procedure: p?.procedure ?? '', process: p?.process ?? '', name: p ? String(p.no) : '' },
})
/** The boxes as they open: what is kept, or an empty permit of the proposed authority */
export function permitForm({ now, authority, procedures }: Permit): Values {
  const empty = { authority, no: '', issued_on: '', valid_until: '', paper: '' }
  if (!now) return { ...chosen(undefined), ...empty }
  return {
    ...chosen(procedures.find(x => x.no === now.procedure)),
    ...{ authority: now.authority, no: now.no, issued_on: now.issued_on },
    ...{ valid_until: now.valid_until ?? '', paper: now.paper ?? '' },
  }
}

type Level = 'procedure' | 'process' | 'name'
/** Another choice empties the lists below it */
export const withLevel = (v: Values, level: Level, chosen: string): Values => ({
  ...v,
  ...(level === 'procedure' && { process: '', name: '' }),
  ...(level === 'process' && { name: '' }),
  [level]: chosen,
})
const once = (all: string[]) => [...new Set(all)]
/** The three linked lists, each with what fits the choice above it */
export function linkedLists(procedures: Procedure[], v: Values, all: boolean) {
  const open = procedures.filter(p => all || p.fits || String(p.no) === v.name)
  const under = open.filter(p => p.procedure === v.procedure)
  return {
    procedures: once(open.map(p => p.procedure)),
    processes: once(under.map(p => p.process)),
    names: under.filter(p => p.process === v.process),
  }
}

/** What follows the permit, in words */
export function declaredAfter(p: Procedure | undefined): string | null {
  if (!p) return null
  if (!p.declares) return 'Which declaration follows is not confirmed yet. Ask your customs broker.'
  if (!p.declares.length) return 'The goods are only stored: no declaration follows.'
  if (p.declares.length > 1) return 'An ECD and an ICD follow this permit.'
  return p.declares[0] === 'ECD' ? 'An ECD follows this permit.' : 'An ICD follows this permit.'
}

export const permitReady = (v: Values) => !!(v.name && v.authority.trim() && v.no.trim() && v.issued_on)
/** What public.fn_zone_permit_save gets */
export const permitToSave = (file: string, v: Values) => ({
  ...{ id: file, procedure: v.name, authority: v.authority.trim(), no: v.no.trim() },
  ...{ issued_on: v.issued_on, valid_until: v.valid_until || null, paper: v.paper.trim() || null },
})
