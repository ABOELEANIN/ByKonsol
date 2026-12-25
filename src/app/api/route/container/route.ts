import { NextResponse } from 'next/server'
import { getMe } from '@/infra/session/me'
import { refuse } from '@/infra/http/refuse'
import { createAdminClient } from '@/infra/supabase/admin'
import { readBody, text } from '@/infra/http/input'
import { containerNo, findContainer, isContainerNo } from '@/features/intel'
import { serviceOff } from '@/features/intel/gate'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * POST /api/route/container {container, line}: journey, events and last known position of a container, from Panvaya.
 * container = ISO 6346 number, line = SCAC code of the shipping line (found by Panvaya when left out).
 * Portal Admins only, until Panvaya allows in writing that customers see the data. Every answer costs 2 credits.
 * Refused while PANVAYA or the master switch is OFF in API INTEGRATIONS.
 */
export async function POST(req: Request) {
  const me = await getMe()
  if (!me) return refuse('Not signed in', 401)
  if (!me.isPlatformAdmin) return refuse('API integrations are for Portal Admins', 403)
  const b = await readBody(req, { container: text, line: text })
  const container = containerNo(b.container)
  if (!isContainerNo(container))
    return refuse('This is not a container number. Check the four letters and the seven digits.', 400)

  const off = await serviceOff('PANVAYA')
  if (off) return off

  const line = b.line.toUpperCase()
  const found = await findContainer(createAdminClient(), process.env, {
    container,
    line: /^[A-Z]{4}$/.test(line) ? line : undefined,
  })
  return 'error' in found ? refuse(found.error, 502) : NextResponse.json({ ok: true, ...found })
}
