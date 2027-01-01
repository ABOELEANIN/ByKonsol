// The statuses of a shipment on My MAP: name, colour, and the events that lead to each. The standard names and colours are here; what the
// Portal Super Admin sets for everyone (Settings, SHIPMENT STATUS SETTINGS) and the events are in the database (ops.shipment_status, md.evt).

type Look = { label: string; color: string }
export const STANDARD_LOOK: Record<string, Look> = {
  BOOKED: { label: 'Booked', color: '#94A3B8' },
  EXPORT_CUSTOMS: { label: 'Export customs', color: '#F97316' },
  LOADING: { label: 'Loading at port', color: '#14B8A6' },
  IN_TRANSIT: { label: 'In transit', color: '#129AF1' },
  ARRIVED: { label: 'Arrived', color: '#22C55E' },
  AT_CUSTOMS: { label: 'At customs', color: '#F59E0B' },
  CLEARED: { label: 'Released', color: '#A3E635' },
  DELIVERED: { label: 'Delivered', color: '#818CF8' },
}

export const FLOWS = ['import', 'export', 'local'] as const
export type Flow = (typeof FLOWS)[number]
/** One row of public.fn_shipment_statuses. No list: the flow never has this status. An empty one: it is switched off there. */
export type KeptStatus = { code: string; name: string | null; color: string | null; planned: boolean } & Record<
  Flow,
  string[] | null
>
export type EventCode = { code: string; name: string }

let kept: Record<string, KeptStatus> = {}
/** Every answer of the map brings them; an older copy without them changes nothing */
export function applyStatuses(list: KeptStatus[] | null | undefined) {
  if (list) kept = Object.fromEntries(list.map(s => [s.code, s]))
}

/** `mode`: how the shipment travels; a truck or a plane is not loaded at a port */
export function statusLook(code: string, mode?: string): Look {
  const { label: atSea, color } = STANDARD_LOOK[code] ?? { label: code, color: '#94A3B8' }
  const label = code === 'LOADING' && mode && mode !== 'SEA' ? 'Loading' : atSea
  return { label: kept[code]?.name ?? label, color: kept[code]?.color ?? color }
}

/** Whether a shipment of this direction (IMPORT, EXPORT, LOCAL), or of any, can reach the status. BOOKED is where all begin. */
export function isUsed(code: string, direction?: string): boolean {
  const s = kept[code]
  if (!s || code === 'BOOKED') return true
  const flows = direction ? FLOWS.filter(f => f === direction.toLowerCase()) : FLOWS
  return flows.some(f => s[f]?.length)
}

/** The event leads to this status from now on, and in the same flow to no other */
export const leadTo = (list: KeptStatus[], flow: Flow, code: string, event: string): KeptStatus[] =>
  list.map(s => {
    const without = s[flow]?.filter(e => e !== event) ?? null
    return { ...s, [flow]: s.code === code && without ? [...without, event] : without }
  })
export const takeAway = (list: KeptStatus[], flow: Flow, code: string, event: string): KeptStatus[] =>
  list.map(s => (s.code === code ? { ...s, [flow]: s[flow]?.filter(e => e !== event) ?? null } : s))

const isColor = (color: string) => /^#[0-9A-F]{6}$/i.test(color)

/** Why the list cannot be saved, or nothing; the database has the same rules (public.fn_shipment_statuses_save) */
export function lacking(list: KeptStatus[]): string {
  if (list.some(s => s.code === 'DELIVERED' && FLOWS.some(f => !s[f]?.length)))
    return 'The last status needs at least one event'
  return list.some(s => s.color && !isColor(s.color)) ? 'This is not a colour' : ''
}

/** What is saved: a name or colour that is the standard is not kept, so the standard can still change */
export const toKeep = (list: KeptStatus[]): KeptStatus[] =>
  list.map(s => {
    const { label, color } = STANDARD_LOOK[s.code]
    const name = s.name?.trim() || null
    return {
      ...s,
      name: name === label ? null : name,
      color: s.color?.toUpperCase() === color ? null : s.color || null,
    }
  })
