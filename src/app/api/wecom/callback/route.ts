import { NextResponse, after, type NextRequest } from 'next/server'
import { textBody } from '@/infra/http/body' // eslint-disable-line local/checked-input -- WeCom sends XML, and the signature is over its exact text
import { readQuery, text } from '@/infra/http/input'
import { createAdminClient } from '@/infra/supabase/admin'
import { callbackSeen, signedByWecom, syncWecom, unseal, wecomKeys, xmlField } from '@/features/messaging/wecomServer'

/**
 * WeCom calls this when somebody in WeChat wrote to an account. Each call is signed and sealed with the values from
 * WECOM SETUP; anything else is refused. The call only says that there is something new: the messages are fetched after the answer,
 * because WeCom waits just 5 seconds.
 */
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const SIGNED = { msg_signature: text, timestamp: text, nonce: text, echostr: text }
const BODY_MAX = 100_000
const refused = () => new NextResponse('Forbidden', { status: 403 })

/** The one-time check when the address is saved at WeCom. */
export async function GET(req: NextRequest) {
  const q = readQuery(req, SIGNED)
  const keys = await wecomKeys(true)
  if (!keys || !signedByWecom(keys.token, q.msg_signature, [q.timestamp, q.nonce, q.echostr])) return refused()
  const word = unseal(keys, q.echostr)
  if (word === null) return refused()
  after(async () => {
    const { error } = await callbackSeen(createAdminClient())
    if (error) console.error('wecom callback', error.code)
  })
  return new NextResponse(word, { status: 200 })
}

export async function POST(req: NextRequest) {
  const q = readQuery(req, SIGNED)
  const raw = await textBody(req, BODY_MAX)
  const keys = await wecomKeys()
  const sealed = xmlField(raw || '', 'Encrypt')
  if (!keys || !sealed || !signedByWecom(keys.token, q.msg_signature, [q.timestamp, q.nonce, sealed])) return refused()
  const xml = unseal(keys, sealed)
  if (xml === null) return refused()
  const openKfid = xmlField(xml, 'OpenKfId')
  if (xmlField(xml, 'Event') === 'kf_msg_or_event' && openKfid)
    after(async () => {
      await syncWecom(createAdminClient(), { openKfid, token: xmlField(xml, 'Token') }).catch((e: Error) =>
        console.error('wecom sync', e.message),
      )
    })
  return new NextResponse('success', { status: 200 })
}
