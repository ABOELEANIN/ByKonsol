import { revalidateTag } from 'next/cache'
import { NextResponse } from 'next/server'
import { getMe } from '@/infra/session/me'
import { refuse } from '@/infra/http/refuse'
import { OWN_ICONS_TAG } from '@/lib/siteIcons'

/** After a change in ICON LIBRARY: the next page anybody opens has the new pictures. */
export async function POST() {
  const me = await getMe()
  if (!me) return refuse('Not signed in', 401)
  if (!me.isSuperAdmin) return refuse('The icon library is only for the Portal Super Admin.', 403)
  revalidateTag(OWN_ICONS_TAG)
  return NextResponse.json({ ok: true })
}
