import { createClient } from '@/infra/supabase/server'
import { jsonBody } from '@/infra/http/body'
import { realSpeedAdd } from '@/features/admin/api'

export const dynamic = 'force-dynamic'

/** Receives the measurements of features/admin/components/RealSpeed.tsx. The database checks every value and counts it. */
export async function POST(req: Request) {
  const { samples } = await jsonBody(req, { max: 20_000 })
  if (!Array.isArray(samples)) return new Response(null, { status: 400 })
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) return new Response(null, { status: 401 })
  const { error } = await realSpeedAdd(supabase, { p_samples: samples })
  return new Response(null, { status: error ? 500 : 204 })
}
