import { notFound } from 'next/navigation'
import { ClaimPage, type Invoice } from '@/features/providers'
import { providerInvoice } from '@/features/providers/api'
import { providerPerson } from '@/features/providers/server'
import { createClient } from '@/infra/supabase/server'
import { found, recordOf } from '@/shared/lib/answers'

export default async function ProviderClaimRequestPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params
  const { first } = await providerPerson()
  const claim = recordOf<Invoice>(found(await providerInvoice(await createClient(), id)))
  if (claim?.side !== 'PROVIDER' || claim.kind !== 'CLAIM') notFound()
  return <ClaimPage key={claim.id} first={claim} above={[first, 'SERVICE PROVIDER']} />
}
