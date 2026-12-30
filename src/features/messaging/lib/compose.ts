// What a new e-mail, an answer or a forwarded e-mail starts with. No database calls.
import { escapeHtml } from '@/shared/lib/format'
import { momentText } from '@/shared/lib/when'

export type ComposeMailbox = { kind: 'shared' | 'personal'; id: string; email: string; label: string }
export type ComposeSource = {
  thread_id: string
  subject: string
  last: {
    from: string
    from_name?: string | null
    to: string[]
    cc: string[]
    sent_at: string | null
    html: string | null
    text: string | null
    message_id: string
    attachments: { name: string; size: number }[]
  }
}
export type ComposeMode = 'new' | 'reply' | 'reply_all' | 'forward'
export const TITLES: Record<ComposeMode, string> = {
  new: 'New email',
  forward: 'Forward',
  reply_all: 'Reply all',
  reply: 'Reply',
}

/** The addresses in a typed line. */
export const addressesIn = (s: string) => s.split(/[,;\s]+/).filter(Boolean)

const PREFIX = /^(re|fwd?)\s*:\s*/i

/** To, cc and subject. An answer to an e-mail of one's own goes to the people it was sent to. */
export function firstFields(source: ComposeSource | null | undefined, mode: ComposeMode, mailbox: string) {
  if (!source || mode === 'new') return { to: '', cc: '', subject: '' }
  const { from, to, cc } = source.last
  let subject = source.subject || ''
  while (PREFIX.test(subject)) subject = subject.replace(PREFIX, '')
  if (mode === 'forward') return { to: '', cc: '', subject: `Fwd: ${subject}` }
  const own = mailbox.toLowerCase()
  const answerTo = from.toLowerCase() === own ? to : [from]
  const has = new Set([own, ...answerTo.map(a => a.toLowerCase())])
  const others = mode === 'reply_all' ? [...to, ...cc].filter(a => !has.has(a.toLowerCase())) : []
  return { to: answerTo.join(', '), cc: others.join(', '), subject: `Re: ${subject}` }
}

/** The earlier e-mail under the one that is written. */
export function quoted(source: ComposeSource, forward: boolean): string {
  const l = source.last
  const when = escapeHtml(l.sent_at ? momentText(l.sent_at) : '')
  const body = l.html || `<p>${escapeHtml(l.text || '').replace(/\n/g, '<br>')}</p>`
  const sender = escapeHtml(l.from_name ? `${l.from_name} <${l.from}>` : l.from)
  const head = forward
    ? `<p>---------- Forwarded message ----------<br>From: ${sender}<br>Date: ${when}<br>Subject: ${escapeHtml(source.subject)}<br>To: ${escapeHtml(l.to.join(', '))}</p>`
    : `<p>On ${when}, ${escapeHtml(l.from_name || l.from)} wrote:</p>`
  return `<p></p><p></p>${head}<blockquote>${body}</blockquote>`
}

const LIMIT = 20 * 1024 * 1024
/** Why a file cannot be attached beside files of `used` bytes, or null. The server refuses more than 20 MB in total. */
export function tooLarge(file: { name: string; size: number }, used: number): string | null {
  if (file.size > LIMIT) return `${file.name} is over 20 MB`
  return used + file.size > LIMIT ? 'Attachments are over 20 MB in total' : null
}
