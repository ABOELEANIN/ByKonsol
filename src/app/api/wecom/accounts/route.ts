import { NextResponse, after, type NextRequest } from 'next/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { createClient } from '@/infra/supabase/server'
import { id, readBody, text } from '@/infra/http/input'
import { refuse } from '@/infra/http/refuse'
import { callerIsPlatformAdmin, setWecomAccount } from '@/features/messaging/api'
import { kfAccounts, kfLink, knownAccounts, syncWecom, wecomKeys } from '@/features/messaging/wecomServer'

/** WECOM SETUP: the customer service accounts at WeCom and the organization of each. Portal Super Admin and Portal Admins only. */
export const dynamic = 'force-dynamic'
export const maxDuration = 60

async function adminOnly() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { no: refuse('Please sign in again', 401) }
  const { data: admin } = await callerIsPlatformAdmin(supabase)
  if (admin !== true) return { no: refuse('Only the Portal Super Admin can change the WeCom connection', 403) }
  const keys = await wecomKeys(true)
  if (!keys?.secret) return { no: refuse('WeCom is not connected yet', 400) }
  return { supabase, keys }
}

export async function GET() {
  const { no, supabase, keys } = await adminOnly()
  if (no) return no
  const [there, { data: known, error }] = await Promise.all([kfAccounts(keys), knownAccounts(supabase)])
  if (there.error) return refuse(there.error, 502)
  if (error) return refuse('The accounts cannot be read', 500)
  const accounts = (there.data || []).map(a => {
    const k = known.find(x => x.open_kfid === a.open_kfid)
    return {
      ...{ open_kfid: a.open_kfid, name: a.name },
      ...{
        organization_id: k?.organization_id || null,
        link_url: k?.link_url || null,
        sync_error: k?.sync_error || null,
      },
    }
  })
  return NextResponse.json({ accounts })
}

export async function POST(req: NextRequest) {
  const { no, supabase, keys } = await adminOnly()
  if (no) return no
  const b = await readBody(req, { open_kfid: text, organization_id: id })
  const account = (await kfAccounts(keys)).data?.find(a => a.open_kfid === b.open_kfid)
  if (!account) return refuse('This account was not found at WeCom', 404)
  const link = b.organization_id ? await kfLink(keys, account.open_kfid) : {}
  if (link.error) return refuse(link.error, 502)
  const { error } = await setWecomAccount(supabase, {
    ...{ p_open_kfid: account.open_kfid, p_name: account.name, p_link: link.data || '' },
    p_organization: b.organization_id || (null as never), // empty = not in use
  })
  if (error) return refuse(error.message, 400)
  // What people wrote in the last three days comes along
  if (b.organization_id)
    after(() =>
      syncWecom(createAdminClient(), { openKfid: account.open_kfid, token: '' }).then(
        () => undefined,
        (e: Error) => console.error('wecom sync', e.message),
      ),
    )
  return NextResponse.json({ ok: true })
}
