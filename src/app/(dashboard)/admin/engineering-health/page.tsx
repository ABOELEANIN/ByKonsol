import { notFound } from 'next/navigation'
import { getMe } from '@/infra/session/me'
import { EngineeringHealthClient, codeMeasures } from '@/features/admin/engineering-health'

export const dynamic = 'force-dynamic'

// Portal Super Admin only: for everybody else the page does not exist, and the database function returns nothing.
export default async function EngineeringHealthPage() {
  const me = await getMe()
  if (!me?.isSuperAdmin) notFound()
  return <EngineeringHealthClient code={codeMeasures()} />
}
