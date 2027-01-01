import { notFound } from 'next/navigation'
import { redirect } from '@/infra/http/open'
import { InvoicePage, type Invoice } from '@/features/providers'
import { providerInvoice } from '@/features/providers/api'
import { getMe } from '@/infra/session/me'
import { createClient } from '@/infra/supabase/server'
import { found, recordOf } from '@/shared/lib/answers'

export default async function ProviderBillPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params
  if (!(await getMe())) redirect('/login')
  const invoice = recordOf<Invoice>(found(await providerInvoice(await createClient(), id)))
  if (invoice?.side !== 'CUSTOMER' || invoice.kind !== 'INVOICE') notFound()
  return (
    <InvoicePage key={invoice.id} first={invoice} above={['/provider-invoices', 'INVOICES OF SERVICE PROVIDERS']} />
  )
}
