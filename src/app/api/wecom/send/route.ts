import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { createClient } from '@/infra/supabase/server'
import { id, rawText, readBody, text } from '@/infra/http/input'
import { refuse } from '@/infra/http/refuse'
import { wecomSendStart } from '@/features/messaging/api'
import { sendAnswer, type Started } from '@/features/messaging/wecomServer'

/**
 * Sends an answer to somebody in WeChat: a text, or a file from the outbox of the person. The database decides who may answer and
 * whether WeChat still takes one (5 answers within 48 hours), and writes it down before it goes out.
 */
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const ANSWER = { contact: id, text: rawText, path: text, name: text, mime: text }

export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return refuse('Please sign in again', 401)
  const b = await readBody(req, ANSWER)
  const { data, error } = await wecomSendStart(supabase, {
    ...{ p_contact: b.contact, p_body: b.text },
    ...(b.path ? { p_media_path: b.path, p_media_name: b.name, p_media_mime: b.mime } : {}),
  })
  if (error) return refuse(error.message, 400)
  const problem = await sendAnswer(createAdminClient(), data as Started, b)
  return problem ? refuse(problem, 502) : NextResponse.json({ ok: true })
}
