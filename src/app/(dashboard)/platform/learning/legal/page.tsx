import { redirect } from 'next/navigation'
import { getMe } from '@/infra/session/me'
import { LegalClient } from '@/features/platform/legal'

export default async function LegalIntelligencePage() {
  const me = await getMe()
  if (!me) redirect('/login')
  if (!me.isSuperAdmin) redirect('/home')
  return <LegalClient />
}
