// What the department portals show, worked out from the steps of the queue. No React, no database.
export type Role = 'super_admin' | 'portal_admin' | 'logistics_manager' | 'stakeholder_admin' | 'stakeholder_user'
export interface QueueRow {
  shipment_step_id: string
  status: string
  due_at: string | null
  started_at: string | null
  completed_at: string | null
  step_id: string
  step_name: string
  step_description: string | null
  phase_name: string
  process_name: string
  shipment_id: string
  shipment_reference: string
  customer_company_id: string
  customer_company: string
  department_id: string
  department_name: string
  record_count: number
  has_form: boolean
  function_id: string | null
  function_name: string | null
}
export interface Dept {
  id: string
  name: string
}

export const ALL = 'all'
const DAY = 86400000
export const isOpen = (r: Pick<QueueRow, 'status'>) => !['COMPLETED', 'SKIPPED'].includes(r.status)
export const isLate = (r: QueueRow) => !!r.due_at && new Date(r.due_at).getTime() < Date.now() && isOpen(r)
const dueSoon = (r: QueueRow) =>
  !!r.due_at && isOpen(r) && !isLate(r) && new Date(r.due_at).getTime() - Date.now() <= 7 * DAY
const doneRecently = (r: QueueRow) =>
  r.status === 'COMPLETED' && !!r.completed_at && Date.now() - new Date(r.completed_at).getTime() <= 30 * DAY

/** The figures every department dashboard (and the consolidated one) shows. */
export function stats(rows: QueueRow[]) {
  return {
    open: rows.filter(isOpen).length,
    inProgress: rows.filter(r => r.status === 'IN_PROGRESS').length,
    overdue: rows.filter(isLate).length,
    dueSoon: rows.filter(dueSoon).length,
    done30: rows.filter(doneRecently).length,
    shipments: new Set(rows.filter(isOpen).map(r => r.shipment_id)).size,
  }
}

/** The departments that have a portal: the person's own, and any that work arrives from. */
export function portalsOf(own: Dept[], rows: QueueRow[]): Dept[] {
  const m = new Map(own.map(d => [d.id, d.name]))
  rows.forEach(r => {
    if (!m.has(r.department_id)) m.set(r.department_id, r.department_name)
  })
  return Array.from(m, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))
}

/** The portal to show: the one that is open, then the one in the address, then the consolidated or the only one. */
export function portalToOpen(open: string, wanted: string, depts: Dept[]): string {
  const consolidated = depts.length > 1
  const ok = (id: string) => (id === ALL ? consolidated : depts.some(d => d.id === id))
  if (ok(open)) return open
  if (ok(wanted)) return wanted
  return consolidated ? ALL : depts[0]?.id || ''
}

interface QueueFilter {
  /** The id of an organization, '' for all of them. */
  company: string
  /** A status, 'OPEN' for everything that is not finished, 'ALL' for everything. */
  status: string
  q: string
}
export const filterSteps = (rows: QueueRow[], f: QueueFilter) =>
  rows.filter(
    r =>
      (!f.company || r.customer_company_id === f.company) &&
      (f.status === 'ALL' || (f.status === 'OPEN' ? isOpen(r) : r.status === f.status)) &&
      (!f.q || `${r.step_name} ${r.shipment_reference} ${r.process_name}`.toLowerCase().includes(f.q.toLowerCase())),
  )

/** The steps, one group for each organization, in the order in which they arrive. */
export function byOrganization(rows: QueueRow[]) {
  const m = new Map<string, { id: string; name: string; items: QueueRow[] }>()
  rows.forEach(r => {
    const g = m.get(r.customer_company_id) || { id: r.customer_company_id, name: r.customer_company, items: [] }
    g.items.push(r)
    m.set(r.customer_company_id, g)
  })
  return Array.from(m.values())
}

/** The figures by department on the consolidated portal, by process on the portal of one department. */
export function breakdownOf(rows: QueueRow[], tab: string, depts: Dept[]) {
  const m = new Map<string, { id: string; name: string; rows: QueueRow[] }>()
  if (tab === ALL) depts.forEach(d => m.set(d.id, { id: d.id, name: d.name, rows: [] }))
  rows.forEach(r => {
    const [id, name] = tab === ALL ? [r.department_id, r.department_name] : [r.process_name, r.process_name]
    const g = m.get(id) || { id, name, rows: [] }
    g.rows.push(r)
    m.set(id, g)
  })
  return Array.from(m.values())
    .map(g => ({ id: g.id, name: g.name, s: stats(g.rows) }))
    .sort((a, b) => b.s.open - a.s.open || a.name.localeCompare(b.name))
}
