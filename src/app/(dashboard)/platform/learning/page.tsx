import { redirect } from '@/infra/http/open'
import { getMe } from '@/infra/session/me'
import { LearningClient } from '@/features/platform/learning'

export default async function LearningPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  if (!me.isSuperAdmin) redirect('/home')
  return <LearningClient />
}
