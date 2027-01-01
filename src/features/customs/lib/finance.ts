/** The taxes customs can ask for on an import, as they are called on the screen */
export const TAXES: Record<string, string> = {
  ...{ DUTY: 'Customs duty', VAT: 'VAT', EXCISE: 'Schedule tax', SALES_TAX: 'Sales tax' },
  ...{ ANTI_DUMPING: 'Anti-dumping duty', SAFEGUARD: 'Safeguard duty' },
  ...{ SERVICE_FEE: 'Service fee', DEVELOPMENT_FEE: 'Development fee', OTHER: 'Other tax' },
}
/** The six methods of the WTO valuation agreement, in the order in which they are tried */
export const VALUE_METHODS: Record<string, string> = {
  1: '1. Transaction value of the goods',
  2: '2. Transaction value of identical goods',
  3: '3. Transaction value of similar goods',
  4: '4. Deductive value',
  5: '5. Computed value',
  6: '6. Fall-back method',
}
