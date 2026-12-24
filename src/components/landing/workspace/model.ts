// The sample workspace of the start page: its first contents and its rules. Everything stays in the browser until a reload.
import { csvCell } from '@/shared/lib/csv'

export const SHIPMENT = 'SH-2841'
export const NAME_LENGTH = 60

export const STATUSES = { TO_DO: 'To do', IN_PROGRESS: 'In progress', DONE: 'Done' } as const
export type Status = keyof typeof STATUSES
const isStatus = (v: unknown): v is Status => typeof v === 'string' && Object.hasOwn(STATUSES, v)
/** What the button of a task does next */
export const NEXT: Record<Status, { status: Status; label: string }> = {
  TO_DO: { status: 'IN_PROGRESS', label: 'Accept' },
  IN_PROGRESS: { status: 'DONE', label: 'Complete' },
  DONE: { status: 'TO_DO', label: 'Reopen' },
}

/** People of the own team, and external organizations: these have a portal and can send updates */
export const EXTERNALS = { SUPPLIER: 'Supplier', CARRIER: 'Carrier', BROKER: 'Customs broker' } as const
export type External = keyof typeof EXTERNALS
export const OWNERS = {
  ...{ MAYA: 'Maya · Operations', OMAR: 'Omar · Finance', NOUR: 'Nour · Warehouse' },
  ...EXTERNALS,
} as const
export type Owner = keyof typeof OWNERS
export const isExternal = (o: Owner): o is External => Object.hasOwn(EXTERNALS, o)

export type Task = { name: string; owner: Owner; due: string; status: Status }
export const startTasks = (): Task[] => [
  { name: 'Confirm packing list', owner: 'SUPPLIER', due: '2027-01-04', status: 'DONE' },
  { name: 'Confirm vessel arrival', owner: 'CARRIER', due: '2027-01-16', status: 'IN_PROGRESS' },
  { name: 'Review clearance file', owner: 'BROKER', due: '2027-01-17', status: 'TO_DO' },
  { name: 'Receive goods', owner: 'NOUR', due: '2027-01-19', status: 'TO_DO' },
]

export const FIELD_TYPES = { text: 'Text', number: 'Number', date: 'Date' } as const
export type FieldType = keyof typeof FIELD_TYPES
export type Table = { name: string; cols: { name: string; type: FieldType }[]; rows: string[][] }
export const startTables = (): Table[] => [
  {
    name: 'Import register',
    cols: [
      { name: 'Shipment', type: 'text' },
      { name: 'Destination', type: 'text' },
      { name: 'Units', type: 'number' },
      { name: 'ETA', type: 'date' },
    ],
    rows: [[SHIPMENT, 'Alexandria', '1000', '2027-01-18']],
  },
]

/** The same list with one entry a place earlier (-1) or later (1) */
export function moved<X>(list: X[], at: number, by: 1 | -1): X[] {
  const out = [...list]
  const [x] = out.splice(at, 1)
  out.splice(at + by, 0, x)
  return out
}

export const changedAt = <X>(list: X[], at: number, change: Partial<X>): X[] =>
  list.map((x, i) => (i === at ? { ...x, ...change } : x))

/** Is the name already used? Capitals do not count. */
export const taken = (names: string[], name: string) => names.some(n => n.toLowerCase() === name.toLowerCase())

export const tableCsv = (t: Table) =>
  [t.cols.map(c => c.name), ...t.rows].map(r => r.map(csvCell).join(',')).join('\r\n')

/** The message an external organization would send when all its tasks are done */
export const samplePayload = (from: External, tasks: Task[]) =>
  JSON.stringify(
    {
      shipment: SHIPMENT,
      from,
      updates: tasks.filter(t => t.owner === from).map(t => ({ step: t.name, status: 'DONE' })),
    },
    null,
    2,
  )

type Update = { step?: unknown; status?: unknown } | null
type Payload = { shipment?: unknown; from?: unknown; updates?: unknown } | null
type Checked = { problem: string } | { tasks: Task[]; count: number }

function payloadOf(text: string): Payload | undefined {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** The updates of a message about this shipment from this sender, or null */
function updatesOf(data: Payload, from: External): Update[] | null {
  const fits = data?.shipment === SHIPMENT && data.from === from && Array.isArray(data.updates)
  return fits && (data.updates as Update[]).length ? (data.updates as Update[]) : null
}

/** Checks a message and gives the tasks as they are after it */
export function applyPayload(text: string, from: External, tasks: Task[]): Checked {
  const data = payloadOf(text)
  if (data === undefined) return { problem: 'Invalid JSON. Check the brackets, quotes and commas.' }
  const updates = updatesOf(data, from)
  if (!updates) return { problem: 'Check the shipment, the sender and the list of updates.' }
  let after = tasks
  const seen = new Set<number>()
  for (const u of updates) {
    const at = tasks.findIndex(t => t.owner === from && t.name === u?.step)
    const status = u?.status
    if (at < 0 || seen.has(at) || !isStatus(status))
      return { problem: 'Each step may appear once and must belong to the sender. Use TO_DO, IN_PROGRESS or DONE.' }
    seen.add(at)
    after = changedAt(after, at, { status })
  }
  return { tasks: after, count: updates.length }
}
