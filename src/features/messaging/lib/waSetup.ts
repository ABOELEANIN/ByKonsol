// WHATSAPP SETUP, server side: do the keys work, and the steps at Meta that the app can do by itself.
import crypto from 'crypto'
import { GRAPH } from './whatsapp'
import type { Check } from './waScreen'

type Keys = { phone_id: string; account_id: string; token: string; app_secret: string; pin: string }
type MetaError = { message?: string; error_user_msg?: string }
type Answer<T> = { data?: T; error?: string }

async function ask<T>(token: string, path: string, body?: object): Promise<Answer<T>> {
  const res = await fetch(`${GRAPH}/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null)
  if (!res) return { error: 'Meta did not answer' }
  const j = (await res.json().catch(() => ({}))) as T & { error?: MetaError }
  if (!res.ok || j.error) return { error: j.error?.error_user_msg || j.error?.message || `HTTP ${res.status}` }
  return { data: j }
}

const check = (key: Check['key'], error?: string): Check => ({ key, ok: !error, ...(error ? { error } : {}) })

const WEEK_S = 7 * 24 * 3600

/** A key that ends within a week is a temporary one. */
const endsSoon = (ends = 0) => ends > 0 && ends - Date.now() / 1000 < WEEK_S

type Phone = { display_phone_number?: string; platform_type?: string }
const phoneOf = (data?: Phone | null) => ({
  number: (data?.display_phone_number || '').replace(/\D/g, ''),
  registered: data?.platform_type === 'CLOUD_API',
})
const notIn = (numbers: { id: string }[] | undefined, phone: string) =>
  numbers?.some(p => p.id === phone) ? undefined : 'The phone number does not belong to this account'

/** Asks Meta about each key. `ok` when they may be saved; a token that ends soon is reported and may be saved. */
export async function checkKeys(k: Keys) {
  const proof = crypto.createHmac('sha256', k.app_secret).update(k.token).digest('hex')
  const [phone, account, secret, life] = await Promise.all([
    ask<Phone>(k.token, `${k.phone_id}?fields=display_phone_number,platform_type`),
    ask<{ data?: { id: string }[] }>(k.token, `${k.account_id}/phone_numbers?fields=id&limit=100`),
    ask(k.token, `${k.phone_id}?fields=id&appsecret_proof=${proof}`),
    ask<{ data?: { expires_at?: number } }>(k.token, `debug_token?input_token=${encodeURIComponent(k.token)}`),
  ])
  const { number, registered } = phoneOf(phone.data)
  const noNumber = number ? undefined : 'This id is not a phone number'
  const must = [
    check('number', phone.error || noNumber),
    check('account', account.error || notIn(account.data?.data, k.phone_id)),
  ]
  // the secret can only be judged when the token itself works
  if (!phone.error) must.push(check('secret', secret.error))
  const checks = [...must]
  if (endsSoon(life.data?.data?.expires_at))
    checks.push(check('token', 'This is a temporary token: WhatsApp stops when it ends. Use a System User token'))
  return { ok: must.every(c => c.ok), number, registered, checks }
}

/** The message templates that the alerts use (fn_wa_queue in the database gives their values). */
const ORG = 'Example Trading'
const TEMPLATES = [
  {
    name: 'byk_step_ready',
    text: 'Update from {{1}} for shipment {{2}}: the step {{3}} is ready for {{4}}. Please act on it in the MyLogistics portal.',
    values: [ORG, 'FIN-0231', 'Customs clearance', 'Logistics'],
    buttons: ['Done', 'Need help'],
  },
  {
    name: 'byk_notice',
    text: 'Notice from {{1}} about shipment {{2}}: {{3}}. Please see the MyLogistics portal for details.',
    values: [ORG, 'FIN-0231', 'The documents have arrived'],
    buttons: [],
  },
  {
    name: 'byk_milestone',
    text: 'Update from {{1}}: shipment {{2}} reached the milestone {{3}}. Please see the MyLogistics portal for details.',
    values: [ORG, 'FIN-0231', 'Vessel departed'],
    buttons: [],
  },
]

async function sendTemplates(k: Keys): Promise<string | undefined> {
  const there = await ask<{ data?: { name: string }[] }>(
    k.token,
    `${k.account_id}/message_templates?fields=name&limit=200`,
  )
  if (there.error) return there.error
  const missing = TEMPLATES.filter(t => !there.data?.data?.some(x => x.name === t.name))
  const sent = await Promise.all(
    missing.map(t =>
      ask(k.token, `${k.account_id}/message_templates`, {
        name: t.name,
        language: 'en',
        category: 'UTILITY',
        components: [
          { type: 'BODY', text: t.text, example: { body_text: [t.values] } },
          ...(t.buttons.length
            ? [{ type: 'BUTTONS', buttons: t.buttons.map(text => ({ type: 'QUICK_REPLY', text })) }]
            : []),
        ],
      }),
    ),
  )
  return sent.find(r => r.error)?.error
}

/** After saving: register the number when needed, let the account send its messages to the app, submit the templates. */
export async function finishSetup(k: Keys, registered: boolean): Promise<Check[]> {
  const register = async () => {
    if (registered) return undefined
    if (!k.pin) return 'This number is not registered yet. Enter a 6-digit PIN and save again'
    return (await ask(k.token, `${k.phone_id}/register`, { messaging_product: 'whatsapp', pin: k.pin })).error
  }
  const [reg, sub, tpl] = await Promise.all([
    register(),
    ask(k.token, `${k.account_id}/subscribed_apps`, {}).then(r => r.error),
    sendTemplates(k),
  ])
  return [check('registered', reg), check('connected', sub), check('templates', tpl)]
}
