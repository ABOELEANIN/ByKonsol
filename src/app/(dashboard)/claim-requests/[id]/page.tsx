import { notFound } from 'next/navigation'
import { redirect } from '@/infra/http/open'
import { ClaimPage, type Invoice } from '@/features/providers'
import { providerInvoice } from '@/features/providers/api'
import { getMe } from '@/infra/session/me'
import { createClient } from '@/infra/supabase/server'
import { found, recordOf } from '@/shared/lib/answers'

export default async function ClaimRequestPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params
  if (!(await getMe())) redirect('/login')
  const claim = recordOf<Invoice>(found(await providerInvoice(await createClient(), id)))
  if (claim?.side !== 'CUSTOMER' || claim.kind !== 'CLAIM') notFound()
  return <ClaimPage key={claim.id} first={claim} above={['/claim-requests', 'CLAIM REQUESTS']} />
}
