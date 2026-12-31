// A new shipping request: what is saved of the form, by the organization itself or by its vendor or customer.
import { getTenantId } from '@/infra/session/tenantClient'
import type { Db } from '@/infra/supabase/types'
import { needed } from '@/shared/lib/answers'
import { issuedRequest, shipmentFromOrders } from '../data/goods'
import { findProcess } from '../data/shipments'
import type { Picked } from '../lib/goods'
import type { cargoToSave } from '../lib/readPapers'

export const EMPTY = {
  module_code: '',
  description: '',
  counterparty_id: '',
  incoterm: 'FCC',
  /** core.trade_capacity, for goods that cross the customs border */
  trade_capacity: '',
  /** The own site, when the sites of the organization are not all in the same area */
  own_site: '',
}
type RequestForm = typeof EMPTY
type CargoToSave = ReturnType<typeof cargoToSave>

/** The organization's own process for the module, else the one ByKONSOL recommends to everyone. */
async function processOf(db: Db, tenantId: string, module: string) {
  const all = needed(await findProcess(db, tenantId, module)) || []
  const process = all.find(p => p.tenant_id === tenantId) ?? all[0]
  if (!process) throw new Error('There is no process for this module yet.')
  return process
}

/** What both sides fill in: a field left empty has no value */
const common = (form: RequestForm, goods: Picked[]) => ({
  description: form.description || null,
  lines: goods.map(g => ({ line_id: g.line.id, qty: Number(g.qty) })),
})

/** Purchasing or Sales asks for goods of the organization's own orders. */
export async function createOwn(
  db: Db,
  module: string,
  form: RequestForm,
  goods: Picked[],
  /** Weight and volume of the packing list, when it was read */
  cargo: CargoToSave,
): Promise<string> {
  const process = await processOf(db, await getTenantId(), module)
  // the database gives the reference; the mode of transport joins it with THE PLAN (step 2, by the Logistics team)
  const own = {
    template_id: process.id,
    reference: '',
    counterparty_id: form.counterparty_id || null,
    trade_capacity: form.trade_capacity || null,
    own_site: form.own_site || null,
    ...(cargo && { cargo }),
  }
  return needed(await shipmentFromOrders(db, { ...own, incoterm: form.incoterm || null, ...common(form, goods) })) ?? ''
}

/** A vendor or customer asks the organization that issued the orders; the Incoterm is the one of the order. */
export async function createIssued(db: Db, module: string, form: RequestForm, goods: Picked[]): Promise<string> {
  return needed(await issuedRequest(db, { issuer: form.counterparty_id, module, ...common(form, goods) })) ?? ''
}
