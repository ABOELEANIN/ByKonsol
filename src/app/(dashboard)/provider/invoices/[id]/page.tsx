import { notFound } from 'next/navigation'
import { InvoicePage, type Invoice } from '@/features/providers'
import { providerInvoice } from '@/features/providers/api'
import { providerPerson } from '@/features/providers/server'
import { createClient } from '@/infra/supabase/server'
import { found, recordOf } from '@/shared/lib/answers'

export default async function ProviderInvoicePage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params
  const { first } = await providerPerson()
  const invoice = recordOf<Invoice>(found(await providerInvoice(await createClient(), id)))
  if (invoice?.side !== 'PROVIDER' || invoice.kind !== 'INVOICE') notFound()
  return <InvoicePage key={invoice.id} first={invoice} above={[first, 'SERVICE PROVIDER']} />
}
