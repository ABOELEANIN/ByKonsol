import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { createClient } from '@/infra/supabase/server'
import { publicHttpsUrl } from '@/infra/http/fetchPublic'
import { readBody, text } from '@/infra/http/input'
import { refuse } from '@/infra/http/refuse'
import { rateKey, rateOk } from '@/features/signup/server'
import { callerIsPlatformAdmin, setWecom } from '@/features/messaging/api'
import { kfAccounts, wecomKeys } from '@/features/messaging/wecomServer'

/**
 * WECOM SETUP, "TEST AND SAVE". The corp id alone is saved at once, because WeCom checks our address before it gives a secret.
 * With a secret, WeCom is asked for its accounts first, and only keys that work are saved. Portal Super Admin and Portal Admins only.
 */
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const KEYS = { corp_id: text, secret: text, relay_url: text, relay_key: text }

type Sent = { corp_id: string; secret: string; relay_key: string }

/** Asks WeCom with the new secret, or with the saved one of the same corp id. `known` is false while there is none yet. */
async function secretFor(b: Sent, relay: URL | null): Promise<{ known: boolean; error?: string }> {
  const old = await wecomKeys(true)
  const secret = b.secret || (old?.corp_id === b.corp_id ? old.secret : '')
  if (!secret) return { known: false }
  const through = relay && { relay_url: relay.href.replace(/\/+$/, ''), relay_key: b.relay_key || old?.relay_key }
  const tested = await kfAccounts({ corp_id: b.corp_id, secret, token: '', aes_key: '', ...through })
  return { known: true, error: tested.error }
}

export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return refuse('Please sign in again', 401)
  const { data: admin } = await callerIsPlatformAdmin(supabase)
  if (admin !== true) return refuse('Only the Portal Super Admin can change the WeCom connection', 403)
  const b = await readBody(req, KEYS)
  if (!(await rateOk(createAdminClient(), rateKey('wecom-setup', user.id), 20, 60)))
    return refuse('Too many tries. Please wait an hour and try again', 429)
  const relay = publicHttpsUrl(b.relay_url)
  if (b.relay_url && !relay) return refuse('The relay address starts with https:// and has a public name', 400)

  const secret = await secretFor(b, relay)
  if (secret.error) return refuse(secret.error, 400)
  const { error } = await setWecom(supabase, {
    ...{ p_corp_id: b.corp_id, p_secret: b.secret, p_relay_url: relay?.href || '', p_relay_key: b.relay_key },
  })
  if (error) return refuse(error.message, 400)
  await wecomKeys(true)
  return NextResponse.json({ ok: true, connected: secret.known })
}
