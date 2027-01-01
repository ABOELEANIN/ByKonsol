/** The shipment of a customs file as it is now (public.fn_file_shipment, docs/adr/0098); the file keeps no copy of it */
import { dayText } from '@/shared/lib/when'

type Text = string | null
type Unit = { container_no: Text; size: Text; seal_no: Text; gross_kg: number | null }
type Invoice = { no: Text; on: Text; currency: Text; value: number | null }
type Packages = { packages: number | null; net_kg: number | null; gross_kg: number | null }
type Facts = [name: string, value: Text][]
export type FromShipment = Record<
  | ('reference' | 'incoterm' | 'mode' | 'load' | 'from' | 'to' | 'carrier' | 'vessel' | 'voyage' | 'bill')
  | ('acid' | 'ucr' | 'company' | 'regime' | 'facility' | 'party'),
  Text
> & {
  shipment: string
  makers: string[] | null
  dates: Record<'etd' | 'atd' | 'eta' | 'ata', Text> | null
  units: Unit[] | null
  packages: Packages | null
  invoices: Invoice[]
  lists: string[]
  documents: { name: string; state: string; at: string }[]
}
const day = (at?: Text) => (at ? dayText(at) : null)
const joined = (...all: (string | number | null | undefined)[]) => all.filter(x => x || x === 0).join(' · ') || null

/** The groups of the page, each with its facts; what the shipment does not know yet is left out */
export const groupsOf = (s: FromShipment): [title: string, facts: Facts][] => [
  [
    'COMPANY AND PARTIES',
    [
      ['Company', s.company],
      ['Operating regime', s.regime],
      ['Factory or warehouse', s.facility],
      ['Vendor or customer', s.party],
      ['Manufacturer', joined(...(s.makers ?? []))],
      ['Incoterm', s.incoterm],
    ],
  ],
  [
    'ROUTE AND TRANSPORT',
    [
      ['Mode of transport', joined(s.mode, s.load)],
      ['Port of loading', s.from],
      ['Port of discharge', s.to],
      ['Carrier', s.carrier],
      ['Vessel or flight', joined(s.vessel, s.voyage)],
      ['Bill of lading or air waybill', s.bill],
      ['Departure planned', day(s.dates?.etd)],
      ['Departed', day(s.dates?.atd)],
      ['Arrival planned', day(s.dates?.eta)],
      ['Arrived', day(s.dates?.ata)],
    ],
  ],
  [
    'NUMBERS AND PAPERS',
    [
      ['ACID', s.acid],
      ['UCRD', s.ucr],
      ['Packing lists', joined(...s.lists)],
      ['Packages', joined(s.packages?.packages)],
      ['NET KG', joined(s.packages?.net_kg)],
      ['GROSS KG', joined(s.packages?.gross_kg)],
    ],
  ],
]
