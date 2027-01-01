// The customs profile of the organization (docs/adr/0093): who the company is stands in COMPANY PROFILE, and here stands what customs
// and the authorities allow it. Data: public.fn_customs_profile.
import type { FieldSpec, Values } from '@/features/customs/fields'
import { REGIMES } from '@/shared/lib/regimes'

type Named = { code: string | null; name?: string | null } | null
type Opt = { value: string; label: string }
export type Kind = 'PROCEDURE' | 'PROGRAMME' | 'REGISTRATION'
export type Authorization = {
  id: string
  kind: Kind
  code: string
  number: string | null
  valid_from: string | null
  valid_until: string | null
  document_ref: string | null
  note: string | null
  state: 'VALID' | 'LATER' | 'EXPIRED' | 'ENDED'
  ended_why: string | null
  ended_on: string | null
}
export type Profile = {
  may: boolean
  structure: Named
  business: Named
  regime: Named
  side: 'MAINLAND' | 'FREE_ZONE' | 'ECONOMIC_ZONE' | null
  zone: string | null
  imports: Named[]
  exports: Named[]
  securities: { kind: string; n: number; currency: string; amount: number }[]
  authorities: Opt[]
  programmes: Opt[]
  rows: Authorization[]
  /** Registers and licences that are kept on another page */
  elsewhere: { kind: 'IMPORTERS' | 'EXPORTERS' | 'ZONE' | 'EZ_ZONE' | 'IDA'; number: string; until: string | null }[]
  /** The procedures the company has without an authorization */
  always: string[]
}

export const SIDES = { MAINLAND: 'Mainland', FREE_ZONE: 'Free zone', ECONOMIC_ZONE: 'Economic zone' }
export const STATES: Record<Authorization['state'], string> = {
  ...{ VALID: 'Valid', LATER: 'Not valid yet', EXPIRED: 'Expired', ENDED: 'Ended' },
}
export const ELSEWHERE = {
  IMPORTERS: { label: 'Importers register', page: '/settings?open=company-profile' },
  EXPORTERS: { label: 'Exporters register', page: '/settings?open=company-profile' },
  ZONE: { label: 'Licence of the free zone', page: '/customs/zones' },
  EZ_ZONE: { label: 'Licence of the economic zone', page: '/customs/economic-zones' },
  IDA: { label: 'Industrial licence', page: '/customs/ida' },
}
export const named = (n: Named) => [n?.code, n?.name].filter(Boolean).join(' · ')
export const allNamed = (list: Named[]) => list.map(named).join(', ')

const PROCEDURES: Opt[] = REGIMES.map(r => ({ value: r.code, label: r.label }))
/** What a new line of this kind can be about */
function choicesOf(p: Profile, kind: Kind): Opt[] {
  if (kind === 'PROGRAMME') return p.programmes
  return kind === 'REGISTRATION' ? p.authorities : PROCEDURES.filter(r => !p.always.includes(r.value))
}
export const nameOf = (p: Profile, { kind, code }: Pick<Authorization, 'kind' | 'code'>) =>
  (kind === 'PROCEDURE' ? PROCEDURES : choicesOf(p, kind)).find(o => o.value === code)?.label ?? code
export const alwaysNames = (p: Profile) => PROCEDURES.filter(r => p.always.includes(r.value)).map(r => r.label)

export const KINDS: { kind: Kind; title: string; add: string; about: string; none: string }[] = [
  {
    ...{ kind: 'PROCEDURE', title: 'AUTHORIZED CUSTOMS PROCEDURES', add: '+ ADD A PROCEDURE', about: 'PROCEDURE' },
    none: 'No other procedure is authorized yet.',
  },
  {
    ...{ kind: 'PROGRAMME', title: 'TRADE PROGRAMMES', add: '+ ADD A PROGRAMME', about: 'PROGRAMME' },
    none: 'No trade programme yet.',
  },
  {
    ...{
      kind: 'REGISTRATION',
      title: 'REGISTRATIONS WITH AUTHORITIES',
      add: '+ ADD A REGISTRATION',
      about: 'AUTHORITY',
    },
    none: 'No registration yet.',
  },
]
const of = (kind: string) => KINDS.find(k => k.kind === kind) ?? KINDS[0]

const KEPT = ['id', 'code', 'number', 'valid_from', 'valid_until', 'document_ref', 'note'] as const
export const formOf = (kind: Kind, a?: Authorization): Values => ({
  kind,
  ...Object.fromEntries(KEPT.map(key => [key, a?.[key] ?? ''])),
})
/** The boxes of the window; what a line is about stays as it was first written */
export const fieldsOf = (p: Profile, v: Values): FieldSpec[] => [
  {
    ...{ key: 'code', label: of(v.kind).about, kind: 'choice', required: true, none: '— select —' },
    options: choicesOf(p, v.kind as Kind),
    when: now => !now.id,
  },
  { key: 'number', label: 'NUMBER', required: v.kind === 'REGISTRATION', max: 100 },
  { key: 'valid_from', label: 'VALID FROM', kind: 'day' },
  { key: 'valid_until', label: 'LAST DAY', kind: 'day' },
  { key: 'document_ref', label: 'PAPER OR FILE NAME' },
  { key: 'note', label: 'NOTE', max: 1000 },
]
