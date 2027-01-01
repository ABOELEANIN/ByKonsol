// Customs rules: what a rule is, its words, and its form (docs/adr/0089). The database gives the answer; nothing is decided here.
import type { FieldSpec, Values } from '@/features/customs/fields'
import type { Json } from '@/infra/supabase/database.types'

type Named = { code: string; name: string }
type Unit = 'DAY' | 'MONTH' | 'YEAR'
type Says = {
  condition: string | null
  documents: string[] | null
  authority: string | null
  guarantee: string | null
  calculation: string | null
  deadline_count: number | null
  deadline_unit: Unit | null
  deadline_from: string | null
  article: string | null
}
export type Version = Says & {
  id: string
  version: number
  name: string
  status: 'DRAFT' | 'REVIEWED' | 'APPROVED' | 'RETIRED'
  direction: string | null
  sides: string[] | null
  regimes: string[] | null
  activities: string[] | null
  purposes: string[] | null
  routes: string[] | null
  hs_codes: string[] | null
  origins: string[] | null
  result: string
  source_code: string
  law_id: string | null
  effective_from: string
  effective_to: string | null
  counts: boolean
  mine: boolean
  own_approval: boolean
  written: string
  writer: string | null
  approved: string | null
  approver: string | null
  retired_why: string | null
  review: boolean
  source_ok: boolean
}
export type Rule = { id: string; no: string; shared: boolean; versions: Version[] }
export type Home = {
  may_write: boolean
  may_approve: boolean
  may_share: boolean
  rules: Rule[]
  sources: { code: string; regulation: string; article: string | null; status: string }[]
  authorities: Named[]
  regimes: Named[]
  activities: Named[]
  routes: string[]
  steps: string[]
  laws: { id: string; title: string }[]
}
export type Used = Says & {
  version_id: string
  no: string
  version: number
  name: string
  result: string
  now: string
  counts: boolean
  why_not: 'RULE' | 'SOURCE' | null
  source: string
}
export type Answer = {
  result: string
  day: string
  rules: Used[]
  missing: string[]
  before: { id: number; on: string; result: string; by: string | null; rules: string[] }[]
}

/** The 8 answers of the owner; a rule itself can give the first six */
export const RESULTS: Record<string, string> = {
  ELIGIBLE: 'Eligible',
  CONDITIONS: 'Eligible with conditions',
  DOCUMENTS: 'Additional documents required',
  APPROVAL: 'Approval required',
  RESTRICTED: 'Restricted',
  PROHIBITED: 'Prohibited',
  MANUAL: 'Manual legal review required',
  INSUFFICIENT: 'Insufficient information',
}
const RULE_RESULTS = ['ELIGIBLE', 'CONDITIONS', 'DOCUMENTS', 'APPROVAL', 'RESTRICTED', 'PROHIBITED']
const STATUS: Record<Version['status'], string> = {
  DRAFT: 'Draft',
  REVIEWED: 'Reviewed',
  APPROVED: 'Approved',
  RETIRED: 'Ended',
}
export const DIRECTIONS: Record<string, string> = {
  IMPORT: 'Import',
  EXPORT: 'Export',
  TRANSIT: 'Transit',
  STORAGE: 'Storage',
}
export const SIDES: Record<string, string> = {
  MAINLAND: 'Mainland',
  FREE_ZONE: 'Free zone',
  ECONOMIC_ZONE: 'Economic zone',
}
export const MISSING: Record<string, string> = {
  direction: 'Import or export',
  purpose: 'The purpose of the goods',
  route: 'The route of the customs file',
  side: 'Mainland or zone of our organization',
  regime: 'The operating regime of our organization',
  activity: 'The type of our organization',
  hs: 'The HS code of the goods',
  origin: 'The country of origin of the goods',
}
export const UNITS: Record<Unit, string> = { DAY: 'days', MONTH: 'months', YEAR: 'years' }

/** The version that counts today comes before what is still being written */
export const currentOf = (r: Rule): Version => r.versions.find(v => v.counts) ?? r.versions[0]
/** A newer version waits beside the one that counts */
export const nextOf = (r: Rule): Version | undefined =>
  r.versions[0] !== currentOf(r) && ['DRAFT', 'REVIEWED'].includes(r.versions[0].status) ? r.versions[0] : undefined
export const statusOf = (v: Version): string => (v.own_approval ? 'Approved by our organization' : STATUS[v.status])

const LISTS = ['sides', 'regimes', 'activities', 'purposes', 'routes', 'hs_codes', 'origins', 'documents'] as const
const TEXTS = [
  ...(['name', 'direction', 'result', 'condition', 'authority', 'guarantee', 'calculation', 'deadline_count'] as const),
  ...([
    'deadline_unit',
    'deadline_from',
    'source_code',
    'article',
    'law_id',
    'effective_from',
    'effective_to',
  ] as const),
]
/** A list stands in the form as one text, such as "IM01,IM03" */
export const listOf = (text: string | undefined): string[] => (text ?? '').split(/[\s,;]+/).filter(Boolean)
export const toggled = (text: string | undefined, code: string): string => {
  const list = listOf(text)
  return (list.includes(code) ? list.filter(x => x !== code) : [...list, code]).join(',')
}
export const ruleForm = (r?: Rule): Values => {
  const v = r?.versions[0]
  return {
    rule: r?.id ?? '',
    shared: String(r?.shared ?? false),
    ...Object.fromEntries(TEXTS.map(key => [key, String(v?.[key] ?? '')])),
    ...Object.fromEntries(LISTS.map(key => [key, (v?.[key] ?? []).join(',')])),
  }
}
export const ruleToSave = (v: Values): { [key: string]: Json } => ({
  ...v,
  shared: v.shared === 'true',
  ...Object.fromEntries(LISTS.map(key => [key, listOf(v[key])])),
})

/** Purposes and routes of the direction that was chosen; without a direction all of them */
const PURPOSE_OF: Record<string, string> = { IMPORT: 'IP', EXPORT: 'EP', TRANSIT: '-', STORAGE: '-' }
const ROUTE_OF: Record<string, string> = { IMPORT: 'IM', EXPORT: 'EX', TRANSIT: 'TR', STORAGE: 'ST' }
export const purposesFor = (direction: string, all: string[]) =>
  all.filter(p => p.startsWith(PURPOSE_OF[direction] ?? ''))
export const routesFor = (direction: string, all: string[]) => all.filter(r => r.startsWith(ROUTE_OF[direction] ?? ''))

const options = (words: Record<string, string>, codes = Object.keys(words)) =>
  codes.map(value => ({ value, label: words[value] }))
export const mainFields = (h: Home): FieldSpec[] => [
  { key: 'name', label: 'NAME OF THE RULE', required: true, max: 200 },
  { key: 'direction', label: 'DIRECTION', kind: 'choice', none: 'All', options: options(DIRECTIONS) },
  {
    ...{ key: 'result', label: 'WHAT THE RULE ANSWERS', kind: 'choice', required: true, none: '— select —' },
    options: options(RESULTS, RULE_RESULTS),
  },
  {
    ...{ key: 'authority', label: 'AUTHORITY', kind: 'choice', none: '—' },
    options: h.authorities.map(a => ({ value: a.code, label: a.name })),
    when: v => v.result === 'APPROVAL',
  },
  { key: 'condition', label: 'CONDITION', max: 1000 },
  { key: 'guarantee', label: 'GUARANTEE', max: 300 },
  { key: 'calculation', label: 'HOW IT IS CALCULATED', max: 300 },
  { key: 'deadline_count', label: 'PERIOD', kind: 'number' },
  {
    ...{ key: 'deadline_unit', label: 'COUNTED IN', kind: 'choice', options: options(UNITS) },
    when: v => !!v.deadline_count,
  },
  { key: 'deadline_from', label: 'COUNTED FROM', max: 200, when: v => !!v.deadline_count },
  { key: 'hs_codes', label: 'HS CODES', max: 2000, hint: '85, 8517, 090121' },
  { key: 'origins', label: 'COUNTRIES OF ORIGIN', max: 1000, hint: 'CN, TR' },
]
export const legalFields = (h: Home): FieldSpec[] => [
  {
    ...{ key: 'source_code', label: 'LEGAL SOURCE', kind: 'choice', required: true, none: '— select —' },
    options: h.sources.map(s => ({ value: s.code, label: s.regulation })),
  },
  { key: 'article', label: 'ARTICLE AND PARAGRAPH', max: 200 },
  ...(h.laws.length
    ? [
        {
          ...{ key: 'law_id', label: 'LAW IN THE REGISTER OF LAWS', kind: 'choice' as const, none: '—' },
          options: h.laws.map(l => ({ value: l.id, label: l.title })),
        },
      ]
    : []),
  { key: 'effective_from', label: 'COUNTS FROM', kind: 'day', required: true },
  { key: 'effective_to', label: 'COUNTS UNTIL', kind: 'day' },
]
/** What a person can do with a version now */
const mayApprove = (v: Version, h: Home) => h.may_approve && (h.may_share || !v.own_approval)
export const stepsOf = (v: Version, shared: boolean, h: Home): { action: string; label: string }[] => {
  const open = { DRAFT: ['REVIEWED', 'APPROVED'], REVIEWED: ['DRAFT', 'APPROVED'], APPROVED: [], RETIRED: [] }[v.status]
  const mayChange = shared ? h.may_share : h.may_write
  // the person who wrote a rule never checks or approves it, except the Super Admin
  const other = h.may_share || !v.mine
  const may: Record<string, boolean> = {
    REVIEWED: mayChange && other,
    DRAFT: mayChange,
    APPROVED: other && mayApprove(v, h),
  }
  const labels: Record<string, string> = {
    ...{ REVIEWED: 'REVIEWED', DRAFT: 'BACK TO A DRAFT' },
    APPROVED: shared && !h.may_share ? 'APPROVE FOR OUR ORGANIZATION' : 'APPROVE',
  }
  return open.filter(action => may[action]).map(action => ({ action, label: labels[action] }))
}
export const mayEnd = (v: Version, shared: boolean, h: Home) =>
  h.may_approve && v.status !== 'RETIRED' && (!shared || h.may_share || v.own_approval)
