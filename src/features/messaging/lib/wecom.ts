/**
 * WeCom (WeChat Customer Service), one ByKONSOL app for all organizations. Server-only.
 * The Portal Super Admin types the keys in WECOM SETUP; they are kept encrypted in the database vault (public.fn_wecom_client).
 * WeCom answers only to known IP addresses, so the calls can go through a small relay server (docs/wecom.md).
 */
import crypto from 'crypto'
import { createAdminClient } from '@/infra/supabase/admin'
import { readLimited } from '@/infra/http/readLimited'
import { wecomClient } from '../data/mailAuth'

const WECOM = 'https://qyapi.weixin.qq.com'
const TIMEOUT_MS = 15_000
/** The bucket whatsapp-media takes files up to 16 MB. */
const MEDIA_MAX = 16_000_000

export type WecomKeys = {
  corp_id: string
  token: string
  aes_key: string
  secret?: string
  relay_url?: string
  relay_key?: string
}
type Answer<T> = { data?: T; error?: string }

const KEEP_MS = 30_000
let kept: { keys: WecomKeys; until: number } | null = null

/** The saved keys, null while nothing is set up. Kept for 30 seconds, because one run makes many calls. */
export async function wecomKeys(fresh = false): Promise<WecomKeys | null> {
  if (!fresh && kept && kept.until > Date.now()) return kept.keys
  const { data, error } = await wecomClient(createAdminClient())
  if (error) throw new Error('The WeCom keys cannot be read')
  const keys = data as WecomKeys | null
  kept = keys && { keys, until: Date.now() + KEEP_MS }
  return keys
}

// ── What WeCom sends to us ──────────────────────────────────────────────────────────────────────────────────────

/** Is this call signed with our token? SHA-1 is what WeCom prescribes. */
export function signedByWecom(token: string, signature: string, parts: [time: string, nonce: string, sealed: string]) {
  const want = Buffer.from(
    crypto
      .createHash('sha1')
      .update([token, ...parts].sort().join(''))
      .digest('hex'),
  )
  const got = Buffer.from(signature)
  return !!token && want.length === got.length && crypto.timingSafeEqual(want, got)
}

/** The text inside a sealed call: 16 random bytes, length, text, corp id. Null when it was not sealed for us. */
export function unseal(keys: Pick<WecomKeys, 'aes_key' | 'corp_id'>, sealed: string): string | null {
  try {
    const key = Buffer.from(`${keys.aes_key}=`, 'base64')
    const open = crypto.createDecipheriv('aes-256-cbc', key, key.subarray(0, 16)).setAutoPadding(false)
    const all = Buffer.concat([open.update(sealed, 'base64'), open.final()])
    const padding = all[all.length - 1]
    if (padding < 1 || padding > 32) return null
    const length = all.readUInt32BE(16)
    const text = all.subarray(20, 20 + length)
    const receiver = all.subarray(20 + length, all.length - padding).toString()
    return text.length === length && receiver === keys.corp_id ? text.toString() : null
  } catch {
    return null
  }
}

/** One field of the small XML messages of WeCom. */
export function xmlField(xml: string, name: 'Encrypt' | 'Event' | 'Token' | 'OpenKfId'): string {
  const from = xml.indexOf(`<${name}>`)
  const to = xml.indexOf(`</${name}>`, from)
  if (from < 0 || to < 0) return ''
  const value = xml.slice(from + name.length + 2, to).trim()
  return value.startsWith('<![CDATA[') && value.endsWith(']]>') ? value.slice(9, -3) : value
}

// ── What we ask WeCom ───────────────────────────────────────────────────────────────────────────────────────────

/** What the usual refusals mean for the person who set WeCom up or answers a message. */
const MEANING: Record<number, string> = {
  40001: 'The secret is wrong. Copy it again from the app in WeCom',
  40013: 'The corp id is wrong. Copy it again from My Company in WeCom',
  45009: 'WeCom allows no more calls right now. Please try again later',
  48002: 'The app may not use WeChat Customer Service yet. Allow it under WeChat Customer Service, API',
  60020:
    'WeCom does not accept calls from this server yet. Add the IP address of the relay server to the trusted IPs of the app',
  60030:
    'WeCom does not accept calls from this server yet. Add the IP address of the relay server to the trusted IPs of the app',
  95018: 'WeChat takes no answer in this conversation now. A colleague may have taken it over in the WeCom app',
}
const TOKEN_ENDED = [40014, 42001]

type Said = { errcode?: number; errmsg?: string }
const reason = (j: Said) => MEANING[j.errcode || 0] || `WeCom: ${j.errmsg || 'no reason given'} (${j.errcode})`

function headersOf(keys: WecomKeys, json: boolean): Record<string, string> {
  return {
    ...(keys.relay_url && keys.relay_key ? { 'X-Relay-Key': keys.relay_key } : {}),
    ...(json ? { 'Content-Type': 'application/json' } : {}),
  }
}

/** One call, directly or through the relay server. Null when nobody answered. */
function call(keys: WecomKeys, path: string, query: Record<string, string>, body?: object | FormData) {
  const url = new URL(`${keys.relay_url || WECOM}/cgi-bin/${path}`)
  for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value)
  const form = body instanceof FormData
  return fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: headersOf(keys, !!body && !form),
    body: form ? body : body && JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => null)
}

/** The answer as JSON; null when there was none or it was something else. */
const read = async <T>(res: Response | null) => (await res?.json().catch(() => null)) as (T & Said) | null

const NO_ANSWER = 'WeCom did not answer'
const NO_RELAY = 'The relay server did not answer as expected. Check its address and key'
const silent = (keys: WecomKeys) => (keys.relay_url ? NO_RELAY : NO_ANSWER)

let pass: { of: string; token: string; until: number } | null = null

/** The access token, valid for two hours. WeCom gives the same one while it lasts, so every server may ask. */
async function accessToken(keys: WecomKeys, fresh = false): Promise<Answer<string>> {
  if (!keys.secret) return { error: 'WeCom is not connected yet' }
  const of = `${keys.corp_id} ${keys.secret}`
  if (!fresh && pass?.of === of && pass.until > Date.now()) return { data: pass.token }
  const res = await call(keys, 'gettoken', { corpid: keys.corp_id, corpsecret: keys.secret })
  const j = await read<{ access_token?: string; expires_in?: number }>(res)
  if (!j) return { error: silent(keys) }
  if (!j.access_token) return { error: reason(j) }
  pass = { of, token: j.access_token, until: Date.now() + ((j.expires_in || 7200) - 300) * 1000 }
  return { data: j.access_token }
}

/** Asks WeCom something; a token that ended early is renewed once. */
async function ask<T>(
  keys: WecomKeys,
  path: string,
  body: object | FormData,
  query: Record<string, string> = {},
  again = false,
): Promise<Answer<T>> {
  const token = await accessToken(keys, again)
  if (!token.data) return { error: token.error }
  const res = await call(keys, path, { access_token: token.data, ...query }, body)
  const j = await read<T>(res)
  if (!j || typeof j.errcode !== 'number') return { error: silent(keys) }
  if (TOKEN_ENDED.includes(j.errcode) && !again) return ask(keys, path, body, query, true)
  return j.errcode ? { error: reason(j) } : { data: j }
}

type KfAccount = { open_kfid: string; name: string }
/** The customer service accounts that the app may use. */
export async function kfAccounts(keys: WecomKeys): Promise<Answer<KfAccount[]>> {
  const r = await ask<{ account_list?: KfAccount[] }>(keys, 'kf/account/list', { offset: 0, limit: 100 })
  return r.error ? { error: r.error } : { data: r.data?.account_list || [] }
}

/** The address that opens the chat with this account in WeChat. */
export async function kfLink(keys: WecomKeys, open_kfid: string): Promise<Answer<string>> {
  const r = await ask<{ url?: string }>(keys, 'kf/add_contact_way', { open_kfid, scene: 'bykonsol' })
  return { data: r.data?.url, error: r.error }
}

/** The names people have in WeChat, by their id. Empty without an answer: a name is never worth losing a message. */
export async function nicknames(keys: WecomKeys, ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map()
  const r = await ask<{ customer_list?: { external_userid: string; nickname?: string }[] }>(
    keys,
    'kf/customer/batchget',
    {
      external_userid_list: ids.slice(0, 100),
    },
  )
  return new Map((r.data?.customer_list || []).map(c => [c.external_userid, c.nickname || '']))
}

export type KfMessage = {
  msgid: string
  open_kfid?: string
  external_userid?: string
  send_time?: number
  origin?: number
  msgtype?: string
} & Record<string, unknown>
type KfPage = { next_cursor?: string; has_more?: number; msg_list?: KfMessage[] }

/** The next messages of an account. `token` comes with a call from WeCom; without it WeCom allows only few of these. */
export const kfMessages = (keys: WecomKeys, open_kfid: string, cursor: string | null, token = '') =>
  ask<KfPage>(keys, 'kf/sync_msg', {
    ...{ open_kfid, limit: 200, voice_format: 0 },
    ...(cursor ? { cursor } : {}),
    ...(token ? { token } : {}),
  })

type WecomFile = { data: Uint8Array<ArrayBuffer>; mime: string; name: string }

/** The file name of a download, also when it is written in Chinese. */
export function fileName(header: string | null): string {
  const wide = /filename\*=utf-8''([^;]+)/i.exec(header || '')?.[1]
  const plain = /filename="?([^";]+)/i.exec(header || '')?.[1]
  try {
    return decodeURIComponent(wide || plain || '')
  } catch {
    return plain || ''
  }
}

/** A photo, voice message or document that somebody sent; WeCom keeps it for three days. */
export async function kfDownload(keys: WecomKeys, media_id: string): Promise<WecomFile | null> {
  const token = await accessToken(keys)
  if (!token.data) return null
  const res = await call(keys, 'media/get', { access_token: token.data, media_id })
  const mime = res?.headers.get('content-type') || 'application/octet-stream'
  if (!res?.ok || /json|text\/plain/.test(mime)) return null
  const data = await readLimited(res.body, MEDIA_MAX).catch(() => null)
  return data && { data, mime, name: fileName(res.headers.get('content-disposition')) }
}

type To = { open_kfid: string; external_userid: string }
const send = async (keys: WecomKeys, to: To, content: object): Promise<{ id?: string; error?: string }> => {
  const r = await ask<{ msgid?: string }>(keys, 'kf/send_msg', {
    ...{ touser: to.external_userid, open_kfid: to.open_kfid },
    ...content,
  })
  return { id: r.data?.msgid, error: r.error }
}

export const kfSendText = (keys: WecomKeys, to: To, text: string) =>
  send(keys, to, { msgtype: 'text', text: { content: text } })

/** WeChat shows JPG and PNG up to 2 MB as a picture; everything else goes as a file. */
const IMAGE_MAX = 2_000_000
export const goesAsImage = (mime: string, size: number) => /^image\/(jpeg|png)$/.test(mime) && size <= IMAGE_MAX

export async function kfSendFile(keys: WecomKeys, to: To, file: { data: Blob; mime: string; name: string }) {
  const type = goesAsImage(file.mime, file.data.size) ? 'image' : 'file'
  const form = new FormData()
  form.set('media', file.data, file.name)
  const up = await ask<{ media_id?: string }>(keys, 'media/upload', form, { type })
  if (!up.data?.media_id) return { error: up.error || NO_ANSWER }
  return send(keys, to, { msgtype: type, [type]: { media_id: up.data.media_id } })
}
