// The pages of the portals, read on the server: one person, one kind of portal
import { redirect } from '@/infra/http/open'
import { getMe } from '@/infra/session/me'
import { PORTALS, type Kind } from './lib/provider'

/** The signed-in person of a service provider, or the page that this person has instead */
export async function providerPerson() {
  const me = await getMe()
  if (!me) redirect('/login')
  if (!me.provider?.length) redirect('/portal')
  const kinds = (Object.keys(PORTALS) as Kind[]).filter(k => me.provider?.includes(k))
  return { me, first: PORTALS[kinds[0]].path }
}
