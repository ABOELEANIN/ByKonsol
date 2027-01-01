import { NextResponse, type NextRequest } from 'next/server'
import { addressNow } from '@/features/navigation/server'
import { createClient } from '@/infra/supabase/server'
import { readQuery, text } from '@/infra/http/input'
import { wantedPage } from '@/infra/session/wantedPage'

export const dynamic = 'force-dynamic'

/** Opens a page of the app at the address that it has in the menu now */
export async function GET(req: NextRequest) {
  const page = wantedPage(readQuery(req, { to: text }).to) || '/home'
  return NextResponse.redirect(req.nextUrl.origin + (await addressNow(await createClient(), page)), 307)
}
