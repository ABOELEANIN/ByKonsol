import { lang } from './mapLib'
import type { PortDetail } from './map-helpers'

const TYPES: Record<string, string> = {
  Seaport: 'Sea port',
  'ICD / multimodal': 'Multimodal terminal',
  Airport: 'Airport',
  'River / lake port': 'Inland waterway',
  'Express hub': 'Express hub',
  'Road border': 'Road border',
  'Road border (local code)': 'Road border',
  'Seaplane base': 'Seaplane base',
  'Border crossing': 'Border crossing',
  Heliport: 'Heliport',
  'Road & rail border': 'Road & rail border',
  'Road & rail border (local code)': 'Road & rail border',
  'Dry port / ICD': 'Dry port',
  'Rail border': 'Rail border',
}
const SIZES: Record<string, string> = {
  Large: 'Large',
  Medium: 'Medium',
  Small: 'Small',
  'Very Small': 'Very small',
  large_airport: 'Large',
  medium_airport: 'Medium',
  small_airport: 'Small',
}
const SERVICES: Record<string, string> = {
  fcl: 'Full containers (OFCL)',
  lcl: 'Less than container load (OLCL)',
  afr: 'Air freight',
  ftl: 'Full truck loads (IFTL)',
  rfc: 'Reefer containers',
}

const known = (keys: string[], words: Record<string, string>) => [...new Set(keys.map(k => words[k]).filter(Boolean))]

export const functionsOf = (d: PortDetail | null | undefined) => known(String(d?.types || '').split('; '), TYPES)
export const servicesOf = (d: PortDetail | null | undefined) => known(Array.isArray(d?.svc) ? d.svc : [], SERVICES)
export const sizeOf = (d: PortDetail | null | undefined) => SIZES[d?.size || ''] || ''

/** The name of a country in the language of the page; the stored name when the code is not known */
export function countryName(code: string, stored: string | null | undefined): string {
  try {
    if (code) return new Intl.DisplayNames([lang()], { type: 'region' }).of(code) || stored || ''
  } catch {
    // not a code: the stored name stays
  }
  return stored || ''
}

export const coordinates = (lat: number, lon: number) =>
  `${Math.abs(lat).toFixed(4)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(4)}° ${lon >= 0 ? 'E' : 'W'}`

/** The kind of place the close-up of a port is drawn as */
export function closeUpKind(kind: string): string {
  if (kind === 'S' || kind === 'W') return 'PORT'
  if (kind === 'A') return 'AIRPORT'
  return kind === 'B' ? 'CUSTOMS' : 'WAREHOUSE'
}
