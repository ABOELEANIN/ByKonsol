import { notFound } from 'next/navigation'
import { ComplianceClient } from '@/features/compliance'
import { getMe } from '@/infra/session/me'

export const dynamic = 'force-dynamic'

// Portal Super Admin, and portal admins with a right for it; the database checks every call.
export default async function ComplianceTestsPage() {
  const me = await getMe()
  if (!me?.isPlatformAdmin) notFound()
  return <ComplianceClient />
}
