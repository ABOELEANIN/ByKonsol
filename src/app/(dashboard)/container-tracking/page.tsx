import { redirect } from '@/infra/http/open'
import { getMe } from '@/infra/session/me'
import { ContainerTracking } from '@/features/intel/tracking'

// CONTAINER TRACKING (25 Dec 2026): where a container is, from the shipping lines through PANVAYA. Portal Admins only
// until Panvaya allows in writing that customers see its data.
export default async function ContainerTrackingPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  if (!me.isPlatformAdmin) redirect('/')
  return <ContainerTracking />
}
