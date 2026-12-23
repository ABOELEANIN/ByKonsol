// Sends one e-mail about an outage of the app. It runs at Supabase, because the app itself is what does not answer.
// Only the database can make it send: audit.fn_outage_mail_post() gives a one-time key, public.fn_outage_mail_take() turns the
// key into the message once, and the message always goes from the mailbox of the owner to that same mailbox.
import { createClient } from 'npm:@supabase/supabase-js@2'
import nodemailer from 'npm:nodemailer@7'

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
})
const answer = (ok: boolean, status: number) => Response.json({ ok }, { status })

Deno.serve(async req => {
  const body = await req.json().catch(() => null)
  const key = String(body?.key ?? '')
  if (req.method !== 'POST' || !UUID.test(key)) return answer(false, 404)
  const { data: mail } = await db.rpc('fn_outage_mail_take', { p_key: key })
  if (!mail) return answer(false, 404)
  let error: string | null = null
  try {
    const post = nodemailer.createTransport({
      host: mail.host,
      port: 465, // the other mail ports are closed at Supabase
      secure: true,
      auth: { user: mail.username, pass: mail.password },
      connectionTimeout: 10_000,
      socketTimeout: 15_000,
    })
    await post.sendMail({ from: mail.address, to: mail.address, subject: mail.subject, text: mail.text })
  } catch (e) {
    error = e instanceof Error ? e.message.slice(0, 200) : 'unknown'
  }
  await db.rpc('fn_outage_mail_done', { p_key: key, p_error: error })
  return answer(!error, error ? 502 : 200)
})
