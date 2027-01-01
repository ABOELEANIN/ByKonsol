// A contract or published tariff as the database gives it, and as the boxes of the screen hold it.
import { LSP_CHOICES } from '@/shared/lib/lspCategories'

export type Step = { from: number; price: number }
export type Line = {
  svc: 'DDEM' | 'DSTG'
  port: string | null
  size: string | null
  basis: 'CONTAINER' | 'SHIPMENT'
  free: number
  steps: Step[]
}
export type Measure = 'CLEARING_DAYS' | 'PORT_DAYS' | 'ARRIVAL_DELAY'
/** What a contract promises, and what happened with the shipments it worked for */
export type Level = {
  measure: Measure
  days: number
  share: number
  /** How many ended so far, and how many of them kept the days */
  n: number
  kept: number
  average: number | null
  /** null: nothing has ended yet, so nobody can say */
  met: boolean | null
}
/** A price of a contract or tariff (ops.contract_price); entered on the page LANDED COST */
export type ContractPrice = {
  charge: string
  name: string | null
  /** The service in Goods & Services, and its name in the other languages */
  service: string | null
  names: Record<string, string> | null
  basis: string
  price: number
  minimum: number | null
  free: number | null
  feet: number | null
  mots: string[] | null
  code: string | null
  country: string | null
  product: string | null
  port: string | null
}
export type Contract = {
  id: string
  tenant_id: string | null
  party_kind: string
  party_name: string
  contract_no: string | null
  valid_from: string
  valid_to: string | null
  currency: string
  /** A tariff of an authority, a port or a terminal, not a price that was agreed */
  is_tariff?: boolean
  /** Which OFCL shipments a standard tariff counts for */
  standard_for?: 'IMPORT' | 'EXPORT' | null
  /** Counts for every one of them without a contract, a chosen tariff or typed values */
  is_standard?: boolean
  doc_path: string | null
  doc_name: string | null
  note: string | null
  may_change: boolean
  /** A shipment counts its days with it: other prices then need the day they begin */
  used?: boolean
  /** Prices before the ones of now */
  versions?: { from: string | null; until: string; lines: number }[]
  levels?: Level[]
  lines: Line[]
  /** For those who may see prices */
  prices?: ContractPrice[]
}
export type StepForm = { from: string; price: string }
export type LineForm = { svc: string; port: string; size: string; basis: string; free: string; steps: StepForm[] }
export type LevelForm = { measure: Measure; days: string; share: string }
export type ContractForm = {
  id: string | null
  published: boolean
  is_tariff: boolean
  party_kind: string
  party_name: string
  contract_no: string
  valid_from: string
  valid_to: string
  currency: string
  note: string
  used: boolean
  change_from: string
  lines: LineForm[]
  levels: LevelForm[]
}

/** Which of the two pages a row belongs to: everything published counts for every organization, so it is a tariff too */
export const isTariff = (c: Pick<Contract, 'tenant_id' | 'is_tariff'>) => !!c.is_tariff || !c.tenant_id

export const PARTY = [
  ...LSP_CHOICES,
  { value: 'CARRIER', label: 'Other carrier (air, rail, courier)' },
  { value: 'INSURER', label: 'Insurer' },
  { value: 'AUTHORITY', label: 'Authority (port, road, customs)' },
  { value: 'SUPPLIER', label: 'Supplier' },
  { value: 'OTHER', label: 'Other' },
]
export const SERVICE = [
  { value: 'DDEM', label: 'Demurrage' },
  { value: 'DSTG', label: 'Storage' },
]
/** The shipping line's charge for an export is detention, the days of an import begin as demurrage */
export const serviceName = (svc: string, c: Contract) =>
  svc === 'DDEM' && c.standard_for === 'EXPORT' ? 'Detention' : labelIn(SERVICE, svc)
/** Which shipments a standard tariff counts for */
export const standardName = (c: Contract) =>
  c.standard_for === 'EXPORT' ? 'Standard for every OFCL export' : 'Standard for every OFCL import'
export const SIZE = [
  { value: '10', label: '10 ft' },
  { value: '20', label: '20 ft' },
  { value: '30', label: '30 ft' },
  { value: '40', label: '40 ft' },
  { value: '45', label: '45 ft' },
  { value: '53', label: '53 ft' },
]
export const BASIS = [
  { value: 'CONTAINER', label: 'Per container' },
  { value: 'SHIPMENT', label: 'Per shipment' },
]
export const MEASURES: { value: Measure; label: string }[] = [
  { value: 'CLEARING_DAYS', label: 'Days from declaration to release' },
  { value: 'PORT_DAYS', label: 'Days of a container in the port' },
  { value: 'ARRIVAL_DELAY', label: 'Days after the planned arrival' },
]
/** The prices under their service, each service once */
export const byService = (prices: ContractPrice[]) =>
  [...new Set(prices.map(p => p.charge))].map(charge => ({ charge, prices: prices.filter(p => p.charge === charge) }))
export const labelIn = (list: { value: string; label: string }[], value: string) =>
  list.find(x => x.value === value)?.label || value

export const newLine = (svc = 'DDEM'): LineForm => ({
  svc,
  port: '',
  size: '',
  basis: 'CONTAINER',
  free: '',
  steps: [{ from: '', price: '' }],
})
export const newContract = (tariff = false): ContractForm => ({
  id: null,
  published: false,
  is_tariff: tariff,
  party_kind: tariff ? 'AUTHORITY' : PARTY[0].value,
  party_name: '',
  contract_no: '',
  valid_from: '',
  valid_to: '',
  currency: 'USD',
  note: '',
  ...{ used: false, change_from: '' },
  lines: [newLine()],
  levels: [],
})
export const toForm = (c: Contract): ContractForm => ({
  id: c.id,
  published: !c.tenant_id,
  is_tariff: isTariff(c),
  party_kind: c.party_kind,
  party_name: c.party_name,
  contract_no: c.contract_no || '',
  valid_from: c.valid_from,
  valid_to: c.valid_to || '',
  currency: c.currency,
  note: c.note || '',
  ...{ used: !!c.used, change_from: '' },
  lines: c.lines.map(l => ({
    svc: l.svc,
    port: l.port || '',
    size: l.size || '',
    basis: l.basis,
    free: String(l.free),
    steps: l.steps.map(s => ({ from: String(s.from), price: String(s.price) })),
  })),
  levels: (c.levels ?? []).map(v => ({ measure: v.measure, days: String(v.days), share: String(v.share) })),
})

const isEmpty = (l: LineForm) => !l.port && !l.size && !l.free && !l.steps.length

/** The measures that the contract does not name yet */
export const freeMeasures = (f: Pick<ContractForm, 'levels'>) =>
  MEASURES.filter(m => !f.levels.some(v => v.measure === m.value))

/** What goes to the database: a line or a price row with nothing in it is left out; one that is half filled in is told. */
export function toSave(f: ContractForm): { data?: ContractForm; problem?: string } {
  // the database speaks of a contract here
  if (f.is_tariff && !f.party_name.trim()) return { problem: 'Enter whose tariff it is' }
  if (f.is_tariff && !f.valid_from) return { problem: 'Enter the first day of the tariff' }
  const lines = f.lines.map(l => ({ ...l, steps: l.steps.filter(s => s.from || s.price) })).filter(l => !isEmpty(l))
  if (lines.some(l => l.steps.some(s => !s.from || !s.price)))
    return { problem: 'Enter both the day and the price, or leave both empty' }
  return { data: { ...f, lines } }
}

/** "7 free days, then from day 8: 20, from day 15: 40" needs only the days and the prices; the words are on the screen. */
export const isOver = (c: Pick<Contract, 'valid_to'>, today: string) => !!c.valid_to && c.valid_to < today
