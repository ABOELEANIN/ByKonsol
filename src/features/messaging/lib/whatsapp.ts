/**
 * WhatsApp Cloud API (one ByKonsol number for all companies). Server-only.
 * The Portal Super Admin types the keys in WHATSAPP SETUP; they are kept encrypted in the database vault (public.fn_whatsapp_client).
 */
import crypto from 'crypto'
import { createAdminClient } from '@/infra/supabase/admin'
import { whatsappClient } from '../data/mailAuth'

/** Meta normally answers within a second; a call that hangs must not hold the message or the queue behind it. */
const TIMEOUT_MS = 15_000

/** Meta keeps v25.0 until July 2028 (developers.facebook.com/docs/graph-api/changelog/versions). */
export const GRAPH = 'https://graph.facebook.com/v25.0'
export const SITE = 'https://bykonsol.vercel.app'

/** The keys of the ByKonsol number */
type WaKeys = {
  token: string
  app_secret: string
  phone_id: string
  account_id: string
  verify_token: string
  number: string
}

const KEEP_MS = 30_000
let kept: { keys: WaKeys; until: number } | null = null

/** The saved keys, null while WhatsApp is not set up. Kept for 30 seconds, because one run may send many messages. */
export async function waKeys(fresh = false): Promise<WaKeys | null> {
  if (!fresh && kept && kept.until > Date.now()) return kept.keys
  const { data, error } = await whatsappClient(createAdminClient())
  if (error) throw new Error('The WhatsApp keys cannot be read')
  const keys = data as WaKeys | null
  kept = keys && { keys, until: Date.now() + KEEP_MS }
  return keys
}

export function validSignature(raw: string, header: string | null, secret: string) {
  if (!secret || !header?.startsWith('sha256=')) return false
  const want = Buffer.from(crypto.createHmac('sha256', secret).update(raw).digest('hex'))
  const got = Buffer.from(header.slice(7))
  return want.length === got.length && crypto.timingSafeEqual(want, got)
}

/** The id of the message, or why Meta refused it */
async function answerOf(res: Response): Promise<{ id?: string; error?: string }> {
  const j = (await res.json().catch(() => null)) as {
    error?: { message?: string; error_data?: { details?: string } }
    messages?: { id?: string }[]
  } | null
  const { error, messages } = j || {}
  if (res.ok) return { id: messages?.[0]?.id }
  return { error: error?.error_data?.details || error?.message || `HTTP ${res.status}` }
}

async function post(body: Record<string, unknown>): Promise<{ id?: string; error?: string }> {
  const e = await waKeys()
  if (!e) return { error: 'WhatsApp is not connected yet' }
  const res = await fetch(`${GRAPH}/${e.phone_id}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${e.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', ...body }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => null)
  return res ? answerOf(res) : { error: 'WhatsApp did not answer' }
}

export const sendText = (to: string, text: string, replyTo?: string) =>
  post({
    to,
    type: 'text',
    text: { body: text.slice(0, 4000), preview_url: false },
    ...(replyTo ? { context: { message_id: replyTo } } : {}),
  })

/** Free-form message with up to 3 reply buttons (only inside the 24-hour window). */
export const sendButtons = (to: string, text: string, buttons: { id: string; title: string }[]) =>
  post({
    to,
    type: 'interactive',
    interactive: {
      type: 'button',
      body: { text: text.slice(0, 1024) },
      action: {
        buttons: buttons
          .slice(0, 3)
          .map(b => ({ type: 'reply', reply: { id: b.id.slice(0, 256), title: b.title.slice(0, 20) } })),
      },
    },
  })

/** Approved template (outside the 24-hour window). Quick-reply buttons carry our step payloads. */
export const sendTemplate = (to: string, name: string, params: string[], buttons: { id: string }[] = []) =>
  post({
    to,
    type: 'template',
    template: {
      name,
      language: { code: 'en' },
      components: [
        {
          type: 'body',
          parameters: params.map(p => ({
            type: 'text',
            text: String(p)
              .replace(/\s*\n\s*/g, ' ')
              .slice(0, 900),
          })),
        },
        ...buttons.map((b, i) => ({
          type: 'button',
          sub_type: 'quick_reply',
          index: String(i),
          parameters: [{ type: 'payload', payload: b.id }],
        })),
      ],
    },
  })

/** Download a photo/document someone sent. */
export async function fetchMedia(mediaId: string): Promise<{ data: ArrayBuffer; mime: string } | null> {
  const e = await waKeys()
  if (!e) return null
  const meta: { url?: string; mime_type?: string } | null = await fetch(`${GRAPH}/${mediaId}`, {
    headers: { Authorization: `Bearer ${e.token}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
    .then(r => r.json())
    .catch(() => null)
  if (!meta?.url) return null
  try {
    const res = await fetch(meta.url, {
      headers: { Authorization: `Bearer ${e.token}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!res.ok) return null
    return {
      data: await res.arrayBuffer(),
      mime: meta.mime_type || res.headers.get('content-type') || 'application/octet-stream',
    }
  } catch {
    return null
  }
}
