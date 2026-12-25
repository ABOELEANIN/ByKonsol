import { NextResponse } from 'next/server'
import { getMe } from '@/infra/session/me'
import { refuse } from '@/infra/http/refuse'
import { createAdminClient } from '@/infra/supabase/admin'
import { readBody, text } from '@/infra/http/input'
import { courierOf, findParcel, isParcelNo, parcelNo } from '@/features/intel'
import { serviceOff } from '@/features/intel/gate'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * POST /api/route/parcel {courier, number}: status and events of a courier parcel, from 17TRACK.
 * courier = code of the list in features/intel/lib/couriers (OTHER: 17TRACK finds the courier itself).
 * Portal Admins only, until 17TRACK allows in writing that customers see the data. A parcel is counted the first time.
 * Refused while TRACK17 or the master switch is OFF in API INTEGRATIONS.
 */
export async function POST(req: Request) {
  const me = await getMe()
  if (!me) return refuse('Not signed in', 401)
  if (!me.isPlatformAdmin) return refuse('API integrations are for Portal Admins', 403)
  const b = await readBody(req, { courier: text, number: text })
  const [courier, number] = [courierOf(b.courier), parcelNo(b.number)]
  if (!courier) return refuse('Choose a courier from the list', 400)
  if (!isParcelNo(number)) return refuse('A tracking number has 5 to 50 letters, digits or dashes', 400)

  const off = await serviceOff('TRACK17')
  if (off) return off

  const found = await findParcel(createAdminClient(), process.env, { number, carrier: courier.track17 })
  return 'error' in found ? refuse(found.error, 502) : NextResponse.json({ ok: true, ...found })
}
