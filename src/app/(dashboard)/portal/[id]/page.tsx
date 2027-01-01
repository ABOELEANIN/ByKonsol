import { redirect } from '@/infra/http/open'
import { getMe } from '@/infra/session/me'
import { StepDetailClient } from '@/features/work/step'

export default async function PortalStepPage(props: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ as?: string }>
}) {
  const searchParams = await props.searchParams
  const params = await props.params
  const me = await getMe()
  if (!me) redirect('/login')
  const actingAs = me.isPlatformAdmin && searchParams.as ? searchParams.as : null
  return <StepDetailClient shipmentStepId={params.id} actingAs={actingAs} />
}
