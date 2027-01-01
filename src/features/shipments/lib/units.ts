// Every truck, container and unit load device (ULD) of a shipment has a line of its own (ops.fn_booking_units, docs/adr/0080).
import { fromBox, toBox } from '@/shared/lib/when'
import { dayOf, type DetailKey, type Fields } from './journey'

type TruckKey = 'loading' | 'etd' | 'eta' | 'driver' | 'phone'
type ContainerKey = 'gross' | 'tare' | 'vgm' | 'temperature' | 'oversize' | 'last_cargo'
export type UnitKey = 'no' | 'seal' | TruckKey | ContainerKey
export type Unit = {
  /** Its place among the equipment of the shipment */
  n: number
  /** PUEGDB-SC42, CNDYGP-40HC, ULCAKE-LDQA */
  code: string
  kind: 'TRUCK' | 'CONTAINER' | 'ULD'
  /** The details a type has, and which of them are needed */
  show: UnitKey[]
  need: UnitKey[]
  /** The shipper or consignee it is for; empty: all of them */
  party: string | null
  now: Record<UnitKey, string | number | null>
}
export type UnitForm = Record<number, Partial<Record<UnitKey | 'party', string>>>
type Hours = Pick<Fields, 'hours'>

const NAMES: Record<UnitKey, string> = {
  ...{ no: 'TRUCK NUMBER', loading: 'TRUCK LOADING DATE', etd: 'DEPARTURE (ETD)', eta: 'ARRIVAL (ETA)' },
  ...{ driver: 'NAME OF THE DRIVER', phone: 'PHONE OF THE DRIVER', seal: 'SEAL NUMBER' },
  ...{ gross: 'GROSS WEIGHT (KG)', tare: 'TARE WEIGHT (KG)', vgm: 'VERIFIED GROSS MASS, VGM (KG)' },
  ...{ temperature: 'TEMPERATURE (°C)', oversize: 'OVERSIZE (CM)', last_cargo: 'LAST CARGO' },
}
export function nameOfUnitKey(u: Pick<Unit, 'kind'>, k: UnitKey, home: boolean) {
  if (k === 'no' && u.kind !== 'TRUCK') return u.kind === 'ULD' ? 'ULD NUMBER' : 'CONTAINER NUMBER'
  if (k === 'gross' && u.kind === 'TRUCK') return 'CARGO WEIGHT (KG)'
  return k === 'eta' && home ? 'ARRIVAL AT THE FACILITY (ETA)' : NAMES[k]
}

export function kindOfUnitKey(k: UnitKey, { hours }: Hours): 'text' | 'date' | 'datetime-local' | 'number' {
  if (k === 'eta' && hours.includes('eta')) return 'datetime-local'
  if (k === 'loading' || k === 'etd' || k === 'eta') return 'date'
  return ['gross', 'tare', 'vgm', 'temperature'].includes(k) ? 'number' : 'text'
}

function boxOf(u: Unit, k: UnitKey, fields: Hours) {
  const value = u.now[k] === null || u.now[k] === undefined ? '' : String(u.now[k])
  const kind = kindOfUnitKey(k, fields)
  if (kind === 'datetime-local') return toBox(value)
  return kind === 'date' ? dayOf(value) : value
}
export const unitForm = (units: Unit[], fields: Hours): UnitForm =>
  Object.fromEntries(
    units.map(u => [u.n, { party: u.party ?? '', ...Object.fromEntries(u.show.map(k => [k, boxOf(u, k, fields)])) }]),
  )

/** What goes to the database: every line with its place and type, an hour in world time */
export const unitsToSave = (units: Unit[], form: UnitForm, fields: Hours) =>
  units.map(u => {
    const { party, ...boxes } = form[u.n] ?? {}
    const now = Object.entries(boxes).map(([k, v]) => {
      const hour = v && kindOfUnitKey(k as UnitKey, fields) === 'datetime-local'
      return [k, hour ? fromBox(v) : v.trim()]
    })
    return { n: u.n, code: u.code, party: party || null, now: Object.fromEntries(now) as Record<string, string> }
  })

/** How many boxes that are needed are still empty */
export const lackingUnits = (units: Unit[], form: UnitForm) =>
  units.reduce((sum, u) => sum + u.need.filter(k => !form[u.n]?.[k]?.trim()).length, 0)

export const trucksOf = (units: Unit[] | undefined) => units?.filter(u => u.kind === 'TRUCK') ?? []
/** The containers by sea, or the unit load devices by air: their numbers are known after the booking */
export const containersOf = (units: Unit[] | undefined) => units?.filter(u => u.kind !== 'TRUCK') ?? []

/** What the trucks carry together beside the weight of the shipment; nothing while no truck has a weight */
export function weightOfTrucks(units: Unit[], form: UnitForm, shipment: number | null | undefined) {
  const given = trucksOf(units)
    .map(u => form[u.n]?.gross?.trim())
    .map(v => (v ? Number(v) : null))
  if (!shipment || given.every(v => v === null)) return null
  const kg = Math.round(given.reduce<number>((sum, v) => sum + (v ?? 0), 0) * 1000) / 1000
  // a truck without its weight may carry the rest
  const differs = kg > shipment || (kg < shipment && given.every(v => v !== null))
  return { kg, shipment, differs }
}

const OF_A_TRUCK: DetailKey[] = ['vessel', 'voyage', 'etd', 'eta', 'loading']
/** With a line for each truck, the booking itself does not ask for a truck and its dates again */
export function withoutTrucks<T extends { fields: Fields; units?: Unit[] }>(of: T): T {
  if (!trucksOf(of.units).length) return of
  const rest = <K extends DetailKey>(keys: K[]) => keys.filter(k => !OF_A_TRUCK.includes(k))
  const { show, need, answer, answer_need } = of.fields
  return {
    ...of,
    fields: {
      ...{ ...of.fields, show: rest(show), need: rest(need) },
      ...{ answer: rest(answer), answer_need: rest(answer_need) },
    },
  }
}
