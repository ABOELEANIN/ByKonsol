// The rules of EMAIL SETUP: which servers belong to which provider, and what may be tested and saved. No React.

import { momentText } from '@/shared/lib/when'
export type Kind = 'shared' | 'personal'

export type Mailbox = {
  id: string
  function_id?: string
  email_address: string
  display_name: string | null
  provider: string
  imap_host: string | null
  imap_port: number | null
  imap_use_ssl: boolean | null
  smtp_host: string | null
  smtp_port: number | null
  smtp_use_ssl: boolean | null
  username: string | null
  sync_status: 'pending' | 'ok' | 'error'
  sync_error: string | null
  last_synced_at: string | null
  is_active: boolean
}

export type Dept = { id: string; name: string; display_order: number; is_active?: boolean | null }

export type Func = {
  id: string
  name: string
  module_code: string | null
  department_id: string | null
  display_order: number
  is_active: boolean | null
}

type Preset = {
  key: string
  label: string
  imap: [string, number, boolean]
  smtp: [string, number, boolean]
  note?: string
}

export const PRESETS: Preset[] = [
  {
    key: 'custom',
    label: 'Organization email (custom domain / cPanel / Plesk)',
    imap: ['', 993, true],
    smtp: ['', 465, true],
    note: 'Ask your IT or hosting provider for the IMAP and SMTP server names. They are often mail.yourdomain.com.',
  },
  {
    key: 'gmail',
    label: 'Gmail or Google Workspace (app password)',
    imap: ['imap.gmail.com', 993, true],
    smtp: ['smtp.gmail.com', 465, true],
    note: 'Turn on 2-Step Verification in your Google account, then create an app password at myaccount.google.com/apppasswords and paste it below. Your normal Gmail password will not work.',
  },
  {
    key: 'outlook',
    label: 'Outlook / Microsoft 365 (app password)',
    imap: ['outlook.office365.com', 993, true],
    smtp: ['smtp.office365.com', 587, false],
    note: 'Your Microsoft 365 admin must allow IMAP and SMTP sign-in for this mailbox. Use an app password if the account has multi-factor sign-in.',
  },
  { key: 'zoho', label: 'Zoho Mail', imap: ['imap.zoho.com', 993, true], smtp: ['smtp.zoho.com', 465, true] },
]

export const ago = (t: string | null) => {
  if (!t) return 'never'
  const s = Math.round((Date.now() - new Date(t).getTime()) / 1000)
  return s < 60
    ? 'just now'
    : s < 3600
      ? `${Math.floor(s / 60)} min ago`
      : s < 86400
        ? `${Math.floor(s / 3600)} h ago`
        : momentText(t)
}

const OUTLOOK = /@(outlook|hotmail|live|msn)\./i
const GMAIL = /@gmail\.com$/i

/** The provider that an address points to */
export const presetFor = (email: string) => (GMAIL.test(email) ? 'gmail' : OUTLOOK.test(email) ? 'outlook' : 'custom')

export type Way = 'imap' | 'gmail-oauth' | 'outlook-oauth'

/** How a mailbox is connected at first: by the sign-in of its provider when that is set up, else by its servers */
export function firstWay(
  mailbox: Pick<Mailbox, 'provider'> | null | undefined,
  email: string,
  ready: { google: boolean; microsoft: boolean },
): Way {
  const provider = mailbox ? mailbox.provider : presetFor(email)
  if (ready.google && provider === 'gmail') return 'gmail-oauth'
  if (ready.microsoft && provider === 'outlook') return 'outlook-oauth'
  return 'imap'
}

/** The fields of the window that connects a mailbox by its servers */
export type Servers = {
  imap_host: string
  imap_port: string
  imap_ssl: boolean
  smtp_host: string
  smtp_port: string
  smtp_ssl: boolean
}
export type MailForm = Servers & { username: string; password: string; display_name: string }

/** The form of a mailbox that does not exist yet */
const NEW_FORM: MailForm = {
  ...{ imap_host: '', imap_port: '993', imap_ssl: true },
  ...{ smtp_host: '', smtp_port: '465', smtp_ssl: true },
  ...{ username: '', password: '', display_name: '' },
}
export const formOf = (m?: Mailbox | null): MailForm =>
  m
    ? {
        ...NEW_FORM,
        imap_host: m.imap_host || '',
        imap_port: String(m.imap_port || NEW_FORM.imap_port),
        imap_ssl: m.imap_use_ssl ?? true,
        smtp_host: m.smtp_host || '',
        smtp_port: String(m.smtp_port || NEW_FORM.smtp_port),
        smtp_ssl: m.smtp_use_ssl ?? true,
        username: m.username || '',
        display_name: m.display_name || '',
      }
    : NEW_FORM

/** The servers of a provider; for an own domain mail.<domain>, or what stands there when there is no domain yet */
export function serversOf(key: string, email: string, now: Servers): Servers {
  const p = PRESETS.find(x => x.key === key) || PRESETS[0]
  const domain = email.split('@')[1]?.trim() || ''
  return {
    imap_host: p.imap[0] || (domain ? `mail.${domain}` : now.imap_host),
    imap_port: String(p.imap[1]),
    imap_ssl: p.imap[2],
    smtp_host: p.smtp[0] || (domain ? `mail.${domain}` : now.smtp_host),
    smtp_port: String(p.smtp[1]),
    smtp_ssl: p.smtp[2],
  }
}

/** The provider to fill in after an address was typed; null when what the person chose or typed must stay */
export function presetAfterEmail(email: string, chosen: string | null, now: Servers): string | null {
  if (chosen === null) return presetFor(email)
  return now.imap_host || now.smtp_host ? null : chosen
}

/** The connection as the test and the save take it */
export const connectionOf = (email: string, f: MailForm) => ({
  email: email.trim(),
  username: (f.username || email).trim(),
  password: f.password,
  imap_host: f.imap_host.trim(),
  imap_port: Number(f.imap_port),
  imap_ssl: f.imap_ssl,
  smtp_host: f.smtp_host.trim(),
  smtp_port: Number(f.smtp_port),
  smtp_ssl: f.smtp_ssl,
})

const complete = (email: string, f: MailForm) => email.includes('@') && !!f.imap_host && !!f.smtp_host

export const canTest = (email: string, f: MailForm) => complete(email, f) && !!f.password

/** A new password must have passed the test; without one, only a mailbox that is connected keeps its saved one */
export const canSave = (email: string, f: MailForm, tested: boolean, reconnect: boolean) =>
  complete(email, f) && (f.password ? tested : reconnect)

/** The name of the provider on the line of a mailbox */
export function providerLabel(m: Pick<Mailbox, 'provider' | 'imap_host'>) {
  if (m.provider === 'gmail') return 'GMAIL · GOOGLE SIGN-IN'
  if (m.provider === 'outlook') return 'OUTLOOK · MICROSOFT SIGN-IN'
  const host = m.imap_host || ''
  if (/gmail|googlemail/i.test(host)) return 'GMAIL'
  if (/office365|outlook/i.test(host)) return 'OUTLOOK'
  return /zoho/i.test(host) ? 'ZOHO' : m.provider.toUpperCase()
}

/** The functions under their departments, and those without one */
export function byDepartment(depts: Dept[], funcs: Func[]) {
  const groups = depts
    .map(dept => ({ dept, functions: funcs.filter(f => f.department_id === dept.id) }))
    .filter(g => g.functions.length)
  return { groups, loose: funcs.filter(f => !depts.some(d => d.id === f.department_id)) }
}
