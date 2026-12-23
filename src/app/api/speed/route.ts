import { createClient } from '@/infra/supabase/server'
import { asSent, readBody } from '@/infra/http/input' // eslint-disable-line local/checked-input -- public.fn_real_speed_add checks every value
import { refuse } from '@/infra/http/refuse'
import { realSpeedAdd } from '@/features/admin/api'

export const dynamic = 'force-dynamic'

/** Receives the measurements of features/admin/components/RealSpeed.tsx. The database checks every value and counts it. */
export async function POST(req: Request) {
  const { samples } = await readBody(req, { samples: asSent }, { max: 20_000 })
  if (!Array.isArray(samples)) return refuse('Send a list of measurements', 400)
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) return refuse('Sign in first', 401)
  const { error } = await realSpeedAdd(supabase, { p_samples: samples })
  if (error) return refuse('The measurements could not be kept', 500)
  return new Response(null, { status: 204 })
}
