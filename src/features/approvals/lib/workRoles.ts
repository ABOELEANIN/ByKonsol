// Work roles of an organization, as the database gives them (ops.work_role, ops.work_right, ops.work_role_grant).
import type { Area } from '@/infra/session/work'

export type Level = 'NONE' | 'SEE' | 'PREPARE' | 'APPROVE'
export type Role = {
  code: string
  looks_only: boolean
  needs_last_day: boolean
  /** How far the role goes in this organization, and in the standard */
  rights: Partial<Record<Area, { level: Level; standard: Level }>>
}
type GrantState = 'NOW' | 'COMING' | 'OVER' | 'ENDED' | 'OFF'
export type Grant = {
  id: string
  role: string
  name: string
  first_day: string
  last_day: string | null
  note: string | null
  by: string | null
  ended_why: string | null
  state: GrantState
}
export type WorkRoles = {
  roles: Role[]
  people: { id: string; name: string }[]
  grants: Grant[]
  /** Only customs people write declarations; `ready` when somebody prepares and somebody else can approve */
  customs_only?: { on: boolean; since: string | null; ready: boolean; module: boolean }
}
export type GrantForm = Record<'user_id' | 'role' | 'first_day' | 'last_day' | 'note', string>

const ROLES: Record<string, string> = {
  CUSTOMS_MANAGER: 'Customs manager',
  CUSTOMS_SPECIALIST: 'Customs specialist',
  SHIPPING_COORDINATOR: 'Shipping coordinator',
  PURCHASING_OFFICER: 'Purchasing officer',
  WAREHOUSE_MANAGER: 'Warehouse manager',
  MANUFACTURING_ENGINEER: 'Manufacturing engineer',
  QUALITY_MANAGER: 'Quality manager',
  INDUSTRIAL_OFFICER: 'Industrial compliance officer',
  FINANCE_ACCOUNTANT: 'Finance accountant',
  FINANCE_MANAGER: 'Finance manager',
  INTERNAL_AUDITOR: 'Internal auditor',
  EXTERNAL_REVIEWER: 'External reviewer',
}
export const roleName = (code: string) => ROLES[code] ?? code
export const AREAS: Record<Area, string> = {
  ORDERS: 'Approvals of orders in the ERP',
  SHIPMENTS: 'Files of the shipments',
  DUTY: 'Customs custody, obligations, guarantees and claims',
  SETTLEMENTS: 'Settlements with customs and exceptions',
  QUALITY: 'Rejected goods and reasons of losses',
  ZONES: 'Free and economic zones',
  INDUSTRY: 'Industrial development and industrial control',
  YEAR: 'Yearly reconciliation and fiscal years',
  ORIGIN: 'Proof of origin and qualified zones',
  COST: 'Landed cost, bills, exchange rates and the books',
  OVERVIEW: 'Control tower and material trace',
}
const LEVELS: Record<Level, string> = {
  NONE: 'Closed',
  SEE: 'Sees',
  PREPARE: 'Prepares',
  APPROVE: 'Prepares and approves the work of others',
}
export const levelsFor = (role: Role) =>
  (Object.keys(LEVELS) as Level[])
    .filter(l => !role.looks_only || l === 'NONE' || l === 'SEE')
    .map(value => ({ value, label: LEVELS[value] }))
export const GRANT: Record<GrantState, { label: string; tone: 'good' | 'open' | 'gone' }> = {
  NOW: { label: 'Counts now', tone: 'good' },
  COMING: { label: 'Begins later', tone: 'open' },
  OVER: { label: 'Over', tone: 'gone' },
  ENDED: { label: 'Taken away', tone: 'gone' },
  OFF: { label: 'Does not count: the person has another account now', tone: 'open' },
}
export const grantForm = (today: string): GrantForm => ({
  ...{ user_id: '', role: '', first_day: today, last_day: '', note: '' },
})
