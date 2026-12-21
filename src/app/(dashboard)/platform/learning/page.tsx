import { redirect } from 'next/navigation'
import { getMe } from '@/infra/session/me'
import LearningClient from './LearningClient'

export default async function LearningPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  if (!me.isSuperAdmin) redirect('/home')
  return <LearningClient />
}
