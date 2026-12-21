import { redirect } from 'next/navigation'
import { getMe } from '@/infra/session/me'

/** Landing page after sign-in: email is the default screen for everyone (the Inbox picks the right tab). */
export default async function HomePage() {
  const me = await getMe()
  if (!me) redirect('/login')
  redirect('/inbox')
}
