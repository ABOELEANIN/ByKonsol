import { refuse } from '@/infra/http/refuse'
import { createClient } from '@/infra/supabase/server'
import { intelAllGet, intelProvider } from './data/api'

/** Why an outside service cannot be asked now, or null: the master switch and its own switch in API INTEGRATIONS. */
export async function serviceOff(code: string) {
  const supabase = await createClient()
  const [all, one] = await Promise.all([intelAllGet(supabase), intelProvider(supabase, { p_code: code })])
  if (all.error || all.data === false) return refuse('All APIs are switched off', 409)
  return one.error || !one.data?.enabled ? refuse('This API is switched off', 409) : null
}
