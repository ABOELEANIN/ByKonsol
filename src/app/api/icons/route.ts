import { revalidateTag } from 'next/cache'
import { NextResponse } from 'next/server'
import { getMe } from '@/infra/session/me'
import { OWN_ICONS_TAG } from '@/lib/siteIcons'

/** After a change in ICON LIBRARY: the next page anybody opens has the new pictures. */
export async function POST() {
  const me = await getMe()
  if (!me) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  if (!me.isSuperAdmin)
    return NextResponse.json({ error: 'The icon library is only for the Portal Super Admin.' }, { status: 403 })
  revalidateTag(OWN_ICONS_TAG)
  return NextResponse.json({ ok: true })
}
