// The taxes beside the duty when a zone sells in the country. The person enters each rate and where it was read: the app knows none.
type Opt = { value: string; label: string }

export type Tax = {
  place: number
  tax_type: string
  base: string
  rate_pct: number
  paper: string
  /** Empty while the value it is worked out on is unknown */
  base_amount: number | null
  amount: number | null
}
export type TaxForm = { id: number } & Record<'tax_type' | 'base' | 'rate_pct' | 'paper', string>

export const TAX_TYPES: Opt[] = [
  { value: 'VAT', label: 'VAT' },
  { value: 'SALES_TAX', label: 'Sales tax' },
  { value: 'EXCISE', label: 'Excise' },
  { value: 'DEVELOPMENT_FEE', label: 'Development fee' },
  { value: 'SERVICE_FEE', label: 'Service fee' },
  { value: 'OTHER', label: 'Other' },
]
export const TAX_BASES: Opt[] = [
  { value: 'CUSTOMS_VALUE', label: 'Value for customs' },
  { value: 'WITH_DUTY', label: 'Value for customs and duty' },
  { value: 'WITH_DUTY_AND_TAXES', label: 'Value for customs, duty and the taxes above' },
  { value: 'SELLING_PRICE', label: 'Selling price of the product' },
]

export const taxForms = (taxes: Tax[] = []): TaxForm[] =>
  taxes.map(t => ({ id: t.place, tax_type: t.tax_type, base: t.base, rate_pct: String(t.rate_pct), paper: t.paper }))
export const withTax = (taxes: TaxForm[]): TaxForm[] => [
  ...taxes,
  { id: 1 + Math.max(0, ...taxes.map(t => t.id)), tax_type: '', base: '', rate_pct: '', paper: '' },
]

/** All of them together; null while one is unknown, never a sum that leaves one out */
export const taxTotal = (taxes: Pick<Tax, 'amount'>[]) =>
  taxes.some(t => t.amount === null)
    ? null
    : Math.round(taxes.reduce((sum, t) => sum + Number(t.amount), 0) * 100) / 100
export const dutyAndTaxes = (duty: number | null, taxes: Pick<Tax, 'amount'>[]) => {
  const total = taxTotal(taxes)
  return duty === null || total === null ? null : Math.round((Number(duty) + total) * 100) / 100
}
