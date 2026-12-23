// The rules of the WECOM screens. No React. (The server side is in wecom.ts, wecomSync.ts and wecomSend.ts.)

/** One conversation, as public.fn_wecom_conversations gives it */
export type Conversation = {
  id: string
  organization_id: string
  organization: string | null
  name: string | null
  nickname: string | null
  partner_contact_id: string | null
  shipment_id: string | null
  shipment: string | null
  last_inbound_at: string | null
  last_at: string | null
  last_body: string | null
  last_direction: 'in' | 'out' | null
  replies_left: number
  can_answer: boolean
}

export type ChatMessage = {
  id: string
  direction: 'in' | 'out'
  kind: string
  body: string | null
  status: string
  error: string | null
  event: string | null
  created_at: string
  media_id: string | null
  media_name: string | null
  media_path: string | null
  users: { full_name: string } | null
}

export type WecomSetup = {
  corp_id: string | null
  token: string | null
  aes_key: string | null
  relay_url: string | null
  has_relay_key: boolean
  callback_ok_at: string | null
  callback: string
}
export type WecomStatus = { ready: boolean; setup?: WecomSetup }
export type SetupAccount = {
  open_kfid: string
  name: string
  organization_id: string | null
  link_url: string | null
  sync_error: string | null
}
export type WecomForm = { corp_id: string; secret: string; relay_url: string; relay_key: string }

/** The corp id is enough for the first step; a relay server always comes with its key. */
export const canSaveWecom = (f: WecomForm, hasRelayKey: boolean) =>
  /^w[\w-]{8,60}$/.test(f.corp_id.trim()) &&
  (!f.relay_url.trim() || (f.relay_url.trim().startsWith('https://') && (hasRelayKey || !!f.relay_key.trim())))

const HOUR = 3_600_000
/** Whole hours left to answer; 0 when WeChat takes no answer any more. */
export const hoursLeft = (lastInbound: string | null, now: number) =>
  lastInbound ? Math.max(0, Math.ceil((Date.parse(lastInbound) + 48 * HOUR - now) / HOUR)) : 0

/** WeChat counts bytes: a Chinese character takes three. */
const TEXT_MAX = 2048
export const textFits = (text: string) => new TextEncoder().encode(text).length <= TEXT_MAX

/** The bucket takes 16 MB. */
export const fileFits = (size: number) => size > 0 && size <= 16_000_000

export const nameOf = (c: Pick<Conversation, 'name'>) => c.name || 'Somebody in WeChat'

/** Conversations whose name, nickname, shipment, organization or last words contain the search */
export function findConversations(list: Conversation[], q: string) {
  const s = q.trim().toLowerCase()
  if (!s) return list
  return list.filter(c =>
    [c.name, c.nickname, c.shipment, c.organization, c.last_body].some(v => v?.toLowerCase().includes(s)),
  )
}
