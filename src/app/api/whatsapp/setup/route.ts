import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { refuse } from '@/infra/http/refuse'
import { createClient } from '@/infra/supabase/server'
import { rateKey, rateOk } from '@/features/signup/server'
import { checkKeys, finishSetup, waKeys } from '@/features/messaging/whatsappServer'
import { callerIsPlatformAdmin, setWhatsapp } from '@/features/messaging/api'
import { readBody, text } from '@/infra/http/input'

/**
 * WHATSAPP SETUP, "TEST AND SAVE": asks Meta whether the keys work, saves them only when they do, then connects the
 * WhatsApp account to the app and sends the message templates for approval. Portal Super Admin and Portal Admins only.
 */
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const KEYS = { phone_id: text, account_id: text, token: text, app_secret: text, pin: text }

type Keys = { phone_id: string; account_id: string; token: string; app_secret: string; pin: string }
/** The secrets that were left empty are the saved ones */
const withSaved = (b: Keys, old: Partial<Keys> | null): Keys => ({
  ...b,
  token: b.token || old?.token || '',
  app_secret: b.app_secret || old?.app_secret || '',
})
/** What is wrong with the keys before Meta is asked, or empty */
function problemIn({ phone_id, account_id, token, app_secret, pin }: Keys) {
  if (![phone_id, account_id].every(v => /^\d{5,}$/.test(v))) return 'The ids from Meta contain only digits'
  if (!token || !app_secret) return 'Enter the access token and the app secret'
  return pin && !/^\d{6}$/.test(pin) ? 'The PIN has 6 digits' : ''
}

export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return refuse('Please sign in again', 401)
  const { data: admin } = await callerIsPlatformAdmin(supabase)
  if (admin !== true) return refuse('Only the Portal Super Admin can change the WhatsApp number', 403)
  const b = await readBody(req, KEYS)
  if (!(await rateOk(createAdminClient(), rateKey('wa-setup', user.id), 20, 60)))
    return refuse('Too many tries. Please wait an hour and try again', 429)

  const keys = withSaved(b, await waKeys(true))
  const wrong = problemIn(keys)
  if (wrong) return refuse(wrong, 400)

  const tested = await checkKeys(keys)
  if (!tested.ok) return NextResponse.json({ saved: false, checks: tested.checks })
  const { error } = await setWhatsapp(supabase, {
    p_phone_id: b.phone_id,
    p_account_id: b.account_id,
    p_number: tested.number,
    p_token: b.token,
    p_app_secret: b.app_secret,
  })
  if (error) return refuse(error.message, 400)
  await waKeys(true)
  const checks = [...tested.checks, ...(await finishSetup(keys, tested.registered))]
  return NextResponse.json({ saved: true, checks })
}
