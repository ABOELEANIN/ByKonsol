// What a price of a contract or a tariff is for (ops.contract_price): the unit it counts, and the shipments it fits.

export const PRICE_BASES: { value: string; label: string }[] = [
  { value: 'CONSIGNMENT', label: 'Consignment' },
  { value: 'CONTAINER', label: 'Container' },
  { value: 'TEU', label: 'TEU' },
  { value: 'TRUCK', label: 'Truck' },
  { value: 'KG', label: 'Kg gross' },
  { value: 'M3', label: 'Cubic metre' },
  { value: 'VALUE_PCT', label: 'Percent of the value' },
  { value: 'CONTAINER_DAY', label: 'Container and day in the port' },
]
export const basisName = (basis: string) => PRICE_BASES.find(b => b.value === basis)?.label ?? basis

/** An amount with its currency, or a percentage of the value of the goods */
export const amountOf = (p: { basis: string; price: number; currency?: string | null }) =>
  p.basis === 'VALUE_PCT' ? `${p.price} %` : `${p.price.toLocaleString('en-US')} ${p.currency ?? ''}`.trim()

type Scope = {
  mots?: string[] | null
  /** A truck, or a step of weight or volume */
  code?: string | null
  feet?: number | null
  country?: string | null
  product?: string | null
  port?: string | null
}
/** The codes that say which shipments a price is for; nothing for a price of every shipment */
export const scopeOf = (p: Scope) =>
  [p.mots?.join(', '), p.code, p.feet && `${p.feet} ft`, p.country, p.product, p.port].filter(Boolean).join(' · ')
