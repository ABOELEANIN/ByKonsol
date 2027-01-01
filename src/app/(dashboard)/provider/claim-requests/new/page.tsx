import { redirect } from '@/infra/http/open'
import { customersOf, NewInvoice, type Home } from '@/features/providers'
import { providerHome } from '@/features/providers/api'
import { providerPerson } from '@/features/providers/server'
import { createClient } from '@/infra/supabase/server'
import { needed, recordOf } from '@/shared/lib/answers'

type Search = { customer?: string; job?: string }
export default async function NewClaimRequestPage(props: { searchParams: Promise<Search> }) {
  const [{ customer, job }, { me, first }, db] = await Promise.all([
    props.searchParams,
    providerPerson(),
    createClient(),
  ])
  const homes = await Promise.all((me.provider ?? []).map(kind => providerHome(db, kind)))
  const all = homes.flatMap(h => recordOf<Home>(needed(h)) ?? [])
  if (!all.some(h => h.money)) redirect(first)
  const customers = new Map(all.flatMap(customersOf).map(c => [c.id, { id: c.id, name: c.name }]))
  return <NewInvoice customers={[...customers.values()]} {...{ customer, job }} back={first} kind="CLAIM" />
}
