// Free days of the container and storage at the port of arrival of a shipment, or at the port of loading of an FCL export (public.fn_shipment_port_days).
import { toBox } from './journey'

export type PortDays = {
  export?: boolean
  /** arrived; an export: its containers entered the port of loading */
  at: string | null
  /** of an export: the empty containers were picked up */
  taken?: string | null
  out: string | null
  back: string | null
  free: number | null
  day: number | null
  cur: string | null
  store_free: number | null
  store_day: number | null
  store_cur: string | null
  contract?: string | null
  store_contract?: string | null
  size?: string | null
  count?: number | null
}
/** A contract or published tariff that can be chosen for a shipment (public.fn_contracts) */
export type ContractChoice = {
  id: string
  party_name: string
  contract_no: string | null
  lines: { svc: string }[]
}
export const choicesFor = (list: ContractChoice[], svc: 'DDEM' | 'DSTG') =>
  list
    .filter(c => c.lines.some(l => l.svc === svc))
    .map(c => ({ value: c.id, label: [c.party_name, c.contract_no].filter(Boolean).join(' ') }))
export type PortDaysForm = Record<Exclude<keyof PortDays, 'export'>, string>

const text = (v?: string | number | null) => (v == null ? '' : String(v))
const moment = (box: string) => (box ? new Date(box).toISOString() : '')

export const portDaysForm = (p: PortDays): PortDaysForm => ({
  at: toBox(p.at),
  taken: toBox(p.taken ?? null),
  out: toBox(p.out),
  back: toBox(p.back),
  free: text(p.free),
  day: text(p.day),
  cur: text(p.cur),
  store_free: text(p.store_free),
  store_day: text(p.store_day),
  store_cur: text(p.store_cur),
  contract: text(p.contract),
  store_contract: text(p.store_contract),
  size: text(p.size),
  count: text(p.count),
})

/** What goes to the database: the dates in world time. */
export const portDaysToSave = (f: PortDaysForm): PortDaysForm => ({
  ...f,
  at: moment(f.at),
  taken: moment(f.taken),
  out: moment(f.out),
  back: moment(f.back),
})
