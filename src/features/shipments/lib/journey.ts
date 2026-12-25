// The journey of a shipment: how it travels, between which ports and when (public.fn_shipment_journey).
import { loadsOf } from '@/shared/lib/loadTypes'

type JourneyMode = 'SEA' | 'AIR' | 'LAND' | 'RAIL' | 'EXPRESS'
export type Journey = {
  mode: string | null
  /** Load type: how much of the container or truck it fills (shared/lib/loadTypes) */
  load: string | null
  vessel: string | null
  voyage: string | null
  from: string | null
  to: string | null
  /** The ports in between, with a comma between them */
  via: string | null
  etd: string | null
  atd: string | null
  eta: string | null
  ata: string | null
}
export type JourneyForm = Record<keyof Journey, string>

export const MODES: [JourneyMode, string][] = [
  ['SEA', 'Sea'],
  ['AIR', 'Air'],
  ['LAND', 'Road'],
  ['RAIL', 'Rail'],
  ['EXPRESS', 'Express'],
]
const DATES = ['etd', 'atd', 'eta', 'ata'] as const

/** A saved moment as a date-and-time box wants it, in the time of this device. */
export function toBox(at: string | null) {
  const d = at ? new Date(at) : null
  if (!d || isNaN(d.getTime())) return ''
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

/** How it travels, also when an older form saved it in other words ("Ocean FCL", "Air freight"). */
const SAID: [RegExp, JourneyMode][] = [
  [/express|courier/i, 'EXPRESS'],
  [/rail/i, 'RAIL'],
  [/air|flight/i, 'AIR'],
  [/road|truck|land|ftl|ltl|grp/i, 'LAND'],
]
export const modeOf = (mode: string | null): JourneyMode | '' =>
  mode ? (SAID.find(([words]) => words.test(mode))?.[1] ?? 'SEA') : ''

export function formOf(j: Journey | null): JourneyForm {
  const text = (k: keyof Journey) => j?.[k] || ''
  const time = (k: 'etd' | 'atd' | 'eta' | 'ata') => toBox(j?.[k] ?? null)
  return {
    mode: modeOf(j?.mode ?? null),
    load: text('load'),
    vessel: text('vessel'),
    voyage: text('voyage'),
    from: text('from'),
    to: text('to'),
    via: text('via'),
    etd: time('etd'),
    atd: time('atd'),
    eta: time('eta'),
    ata: time('ata'),
  }
}

/** Another way to travel: a load type that does not go with it is emptied */
export const loadFor = (mode: string, load: string) => (loadsOf(mode).some(t => t.code === load) ? load : '')

/** The ports in between as a list, and back */
export const viaList = (via: string | null) => (via || '').split(',').filter(Boolean)

/** What goes to the database: the boxes with their moments in world time. */
export function toSave(f: JourneyForm): JourneyForm {
  const out = { ...f, load: loadFor(f.mode, f.load) }
  DATES.forEach(k => {
    out[k] = f[k] ? new Date(f[k]).toISOString() : ''
  })
  return out
}
