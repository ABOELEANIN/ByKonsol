// One mailer for account e-mails (registration, forgot password, decisions). Server only.
// Sends from ByKONSOL's own addresses through Resend when RESEND_API_KEY is set (Vercel Marketplace). Without it, or
// when Resend refuses, it uses the SMTP account in the SMTP_* environment variables. Without one it is "off", unless
// MAIL_FALLBACK=mailbox allows the portal's own connected mailbox. Notes to the Portal Super Admin may
// always use that mailbox, as the website assistant already does.
import nodemailer from 'nodemailer'
import { hasLogin, smtpTransport, withToken } from '@/features/messaging/mailServer'
import type { createAdminClient } from '@/infra/supabase/admin'
import { portalMailbox } from '../data/admin.server'
import type { Mail } from './mailTexts'

type Admin = ReturnType<typeof createAdminClient>
const smtpSet = () => !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS)

/** ByKONSOL's own addresses: app = codes, passwords and registration, update = decisions and notes */
const SENDERS = { app: 'MyLogistics <app@bykonsol.app>', update: 'MyLogistics <update@bykonsol.app>' }

const TIMES = { connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 40_000 }

/** Sends through Resend. False when it is not set up or did not take the mail: then the caller uses the older way. */
export async function byResend(from: keyof typeof SENDERS, to: string, mail: Pick<Mail, 'subject' | 'html'>) {
  const pass = process.env.RESEND_API_KEY
  if (!pass) return false
  try {
    await nodemailer
      .createTransport({ host: 'smtp.resend.com', port: 465, secure: true, auth: { user: 'resend', pass }, ...TIMES })
      .sendMail({ from: SENDERS[from], to, ...mail })
    return true
  } catch (e) {
    console.error('Resend did not take a mail:', (e as { code?: string })?.code || 'error')
    return false
  }
}

export const mailReady = () => !!process.env.RESEND_API_KEY || smtpSet() || process.env.MAIL_FALLBACK === 'mailbox'

async function bySmtp(to: string, mail: Mail) {
  const port = Number(process.env.SMTP_PORT || 465)
  const t = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    ...TIMES,
  })
  await t.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, ...mail })
}

/** The ways from before Resend: the SMTP account, or the portal's connected mailbox where that is allowed */
async function olderWay(admin: Admin, to: string, mail: Mail, toOwner: boolean): Promise<boolean> {
  try {
    if (smtpSet()) {
      await bySmtp(to, mail)
      return true
    }
    if (!toOwner && process.env.MAIL_FALLBACK !== 'mailbox') return false
    const cred = await portalMailbox(admin)
    if (!cred || !hasLogin(cred)) return false
    await (
      await smtpTransport({
        host: cred.smtp_host,
        port: cred.smtp_port,
        secure: cred.smtp_ssl !== false,
        user: cred.username,
        password: cred.password,
        accessToken: (await withToken(cred)).accessToken,
      })
    ).sendMail({ from: { name: 'MyLogistics', address: String(cred.email) }, to, ...mail })
    return true
  } catch (e) {
    console.error('account mail not sent:', (e as { code?: string })?.code || 'error')
    return false
  }
}

/** True when sent. Never throws: a mail problem is logged (without the address) and must not break the request. */
export async function sendMail(
  admin: Admin,
  to: string,
  mail: Mail,
  { toOwner = false, from = 'app' }: { toOwner?: boolean; from?: keyof typeof SENDERS } = {},
): Promise<boolean> {
  return (await byResend(from, to, mail)) || olderWay(admin, to, mail, toOwner)
}
