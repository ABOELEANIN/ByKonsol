import { NextRequest } from 'next/server'
import { googleClient, mailSignInReturned, redirectUri, type MailProvider } from '@/features/messaging/mailServer'
import { emailSaveGoogle } from '@/features/messaging/api'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const GOOGLE: MailProvider = {
  name: 'Google',
  cookie: 'byk_g_oauth',
  path: '/api/email/oauth/google',
  failure: 'google_error',
  success: email => `google=${encodeURIComponent(email)}`,
  refused: ({ error }) => (error === 'access_denied' ? 'Google sign-in was cancelled' : `Google said: ${error}`),
  client: googleClient,
  tokenUrl: 'https://oauth2.googleapis.com/token',
  redirectUri,
  mailAllowed: scope => scope.includes('https://mail.google.com/'),
  allowMail: 'Please tick the box that lets MyLogistics read, send and organise your Gmail, then try again',
  who: async token => {
    const answer = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${token.access_token}` },
    })
    const info: { email?: string; name?: string } = await answer.json().catch(() => ({}))
    return { email: String(info.email || ''), name: info.name || null }
  },
  save: emailSaveGoogle,
}

/** Google sends the user back here; we swap the code for a lasting sign-in and save the mailbox. */
export const GET = (req: NextRequest) => mailSignInReturned(req, GOOGLE)
