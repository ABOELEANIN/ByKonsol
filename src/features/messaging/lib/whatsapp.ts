/**
 * WhatsApp Cloud API (one ByKonsol number for all companies). Server-only.
 * Switched on by the Portal Super Admin with these Vercel environment variables:
 *   WHATSAPP_TOKEN            permanent System User access token
 *   WHATSAPP_PHONE_NUMBER_ID  the ByKonsol number's Phone Number ID
 *   WHATSAPP_APP_SECRET       the Meta app secret (signs every webhook call)
 *   WHATSAPP_VERIFY_TOKEN     any word, also typed into Meta's webhook settings
 *   WHATSAPP_DISPLAY_NUMBER   the number people message, e.g. 201001234567
 */
import crypto from 'crypto'

/** Meta normally answers within a second; a call that hangs must not hold the message or the queue behind it. */
const TIMEOUT_MS = 15_000

const GRAPH = 'https://graph.facebook.com/v21.0'
export const SITE = 'https://bykonsol.vercel.app'

export const waEnv = () => ({
  token: process.env.WHATSAPP_TOKEN || '',
  phoneId: process.env.WHATSAPP_PHONE_NUMBER_ID || '',
  appSecret: process.env.WHATSAPP_APP_SECRET || '',
  verifyToken: process.env.WHATSAPP_VERIFY_TOKEN || '',
  display: (process.env.WHATSAPP_DISPLAY_NUMBER || '').replace(/[^0-9]/g, ''),
})
export const waReady = () => {
  const e = waEnv()
  return !!(e.token && e.phoneId && e.appSecret && e.display)
}

export function validSignature(raw: string, header: string | null) {
  const secret = waEnv().appSecret
  if (!secret || !header?.startsWith('sha256=')) return false
  const want = Buffer.from(crypto.createHmac('sha256', secret).update(raw).digest('hex'))
  const got = Buffer.from(header.slice(7))
  return want.length === got.length && crypto.timingSafeEqual(want, got)
}

async function post(body: Record<string, unknown>): Promise<{ id?: string; error?: string }> {
  const e = waEnv()
  const res = await fetch(`${GRAPH}/${e.phoneId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${e.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', ...body }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => null)
  if (!res) return { error: 'WhatsApp did not answer' }
  const j = (await res.json().catch(() => ({}))) as {
    error?: { message?: string; error_data?: { details?: string } }
    messages?: { id?: string }[]
  }
  if (!res.ok) return { error: j?.error?.error_data?.details || j?.error?.message || `HTTP ${res.status}` }
  return { id: j?.messages?.[0]?.id }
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
  const e = waEnv()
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
