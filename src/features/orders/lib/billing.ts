// The organization on the bill of an order, when it is not the supplier or the customer itself (docs/adr/0122). No React.
import type { OrderKind } from './ordersExcel'
import type { NewParty } from './orderRules'
import type { Order, Party } from './ordersShared'

/** What it is called: a purchase order is billed by somebody, a sales order is billed to somebody */
export const BILLING: Record<OrderKind, { label: string; said: string; column: string; same: string; hint: string }> = {
  PO: {
    ...{ label: 'BILLED BY', said: 'Billed by', column: 'Billed By', same: 'Same as the shipper' },
    hint: 'Only when another organization than the shipper sends the invoice. It can be in any country.',
  },
  SO: {
    ...{ label: 'BILL TO', said: 'Bill to', column: 'Bill To', same: 'Same as the consignee' },
    hint: 'Only when another organization than the consignee gets the invoice. It can be in any country.',
  },
}

/** As public.fn_save_orders takes it: one of the list, or the details of a new one */
export type Billing = { id?: string; key?: string; tax_id?: string; name?: string; country?: string }

/** The organization on the bill as the three columns of a file */
export const billingCells = (b: Order['billing']) => [b?.tax_id ?? '', b?.name ?? '', b?.country_code ?? '']

/** What a file says; undefined when it says nothing, and then the order keeps what it has */
export const billingIn = (tax_id = '', name = '', country = ''): Billing | undefined =>
  tax_id || name ? { tax_id, name, country: (country || 'EG').toUpperCase().slice(0, 2) } : undefined

/** The field of the order form: what is typed, the organization it stands for, or a new one */
export type BillingDraft = { text: string; id?: string; key?: string; fresh?: NewParty }

export const pickBilling = (text: string, party: Party | undefined): BillingDraft => ({
  text,
  ...(party && { id: party.id, key: party.key }),
})
export const freshBilling = (kind: OrderKind, text: string): BillingDraft => ({
  text: '',
  fresh: { name: text, tax_id: '', country: 'EG', category: kind === 'PO' ? 'VENDOR' : 'CUSTOMER' },
})
export function billingOut({ id, key, fresh }: BillingDraft): Billing | null {
  if (fresh) return { name: fresh.name, tax_id: fresh.tax_id, country: fresh.country }
  return id || key ? { id, key: id ? undefined : key } : null
}
export function billingProblem({ text, id, key, fresh }: BillingDraft): string {
  if (fresh)
    return fresh.name.trim() && fresh.tax_id.trim() ? '' : 'give the organization on the bill a name and tax ID'
  return text.trim() && !id && !key ? 'choose the organization on the bill from the list, or leave it empty' : ''
}

const newOne = (b: Billing) => (b.name ? [] : ['New organization on the bill: add the name'])
const knownOne = (p: Party) => (p.approval === 'rejected' ? [`${p.name} was rejected as an external organization`] : [])

/** The organization on the bill of an uploaded order, looked up in the list; none when it is the supplier or customer itself */
export function checkBilling(
  billing: Billing | null | undefined,
  find: (who: Billing) => Party | undefined,
  party: Party | undefined,
): { billing?: Billing | null; problems: string[] } {
  if (!billing) return { billing, problems: [] }
  const { tax_id, name, country } = billing
  const said = { tax_id, name, country }
  const p = find(said)
  if (!p) return { billing: said, problems: newOne(said) }
  if (p === party) return { billing: null, problems: [] }
  return { billing: { ...said, id: p.id || undefined, key: p.key }, problems: knownOne(p) }
}
/** Nobody knows this organization yet and it has no tax ID: it gets a temporary one */
export const isTemporary = (b: Billing | null | undefined) => !!b && !b.id && !b.key && !b.tax_id
