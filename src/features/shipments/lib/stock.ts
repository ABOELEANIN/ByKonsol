// The tab STOCK of the page WAREHOUSE (docs/adr/0085), from public.fn_stock_home.
import type { Site } from './next'

type Kind = 'RECEIPT' | 'OPENING' | 'LOADING' | 'HELD' | 'USABLE' | 'DISCARDED' | 'CORRECTION' | 'CUSTOMS_OK'
export type Entry = {
  id: string
  kind: Kind
  /** A linked counter entry: the first one is taken back */
  back: boolean
  qty: number
  damaged: number
  day: string
  at: string
  paper: string | null
  why: string | null
  by: string | null
  shipment: string | null
  ref: string | null
}
export type Lot = {
  item: string
  name: string
  uom: string
  lot: string
  site: string
  day: string
  source: 'IMPORT' | 'PRODUCTION' | 'BY_HAND' | 'RECEIPT' | 'FOREIGN' | 'OPENING'
  party: string | null
  paper: string | null
  got: number
  loaded: number
  usable: number
  held: number
  may: number
  under_customs: boolean
  /** Its quantity comes from customs or production and is corrected there */
  fixed: boolean
  /** The lot itself is under customs, not only what went into it */
  own: boolean
  origin: string | null
  proven: boolean
  value: number | null
  currency: string | null
  entries: Entry[]
}
export type Stock = { may: boolean; customs: boolean; sites: Site[]; lots: Lot[] }

export const SOURCE: Record<Lot['source'], string> = {
  IMPORT: 'Import (ICD)',
  PRODUCTION: 'Own production',
  BY_HAND: 'Entered by hand',
  RECEIPT: 'Local purchase (LIN)',
  FOREIGN: 'Foreign purchase (FIN)',
  OPENING: 'Opening stock',
}
export const ENTRY: Record<Kind, string> = {
  RECEIPT: 'Received',
  OPENING: 'Opening stock',
  LOADING: 'Loaded for a customer',
  HELD: 'Into quarantine',
  USABLE: 'Usable again',
  DISCARDED: 'Left with a paper',
  CORRECTION: 'Corrected',
  CUSTOMS_OK: 'Local sale recorded by Customs',
}

export type Way = 'HELD' | 'USABLE' | 'DISCARDED' | 'CORRECTION' | 'CUSTOMS'
export const WAY: Record<Way, string> = {
  HELD: 'PUT INTO QUARANTINE',
  USABLE: 'USABLE AGAIN',
  DISCARDED: 'LEAVES WITH A PAPER',
  CORRECTION: 'CORRECT THE QUANTITY',
  CUSTOMS: 'RECORD THE LOCAL SALE',
}
/** What this person can do with a lot now */
export function waysOf(l: Lot, s: Pick<Stock, 'may' | 'customs'>): Way[] {
  const store = s.may && !l.own
  const ways: [Way, boolean][] = [
    ['HELD', store && l.usable > 0],
    ['USABLE', store && l.held > 0],
    ['DISCARDED', store && l.held > 0],
    ['CORRECTION', store && !l.fixed],
    ['CUSTOMS', s.customs && l.under_customs && l.usable > l.may],
  ]
  return ways.filter(([, on]) => on).map(([way]) => way)
}
export type StepForm = { qty: string; paper: string; why: string }
/** A paper for what leaves and for customs, a reason for everything else */
export const needsPaper = (way: Way) => way === 'DISCARDED' || way === 'CUSTOMS'
export const stepReady = (way: Way, f: StepForm) =>
  !!Number(f.qty) && (way === 'CORRECTION' || Number(f.qty) > 0) && !!(needsPaper(way) ? f.paper : f.why).trim()

export type OpeningForm = {
  item: string
  name: string
  lot: string
  qty: string
  site: string
  day: string
  paper: string
}
export const openingReady = (f: OpeningForm, sites: Site[]) =>
  !!f.item && !!f.lot.trim() && Number(f.qty) > 0 && !!f.paper.trim() && !!f.day && (!!f.site || !sites.length)
