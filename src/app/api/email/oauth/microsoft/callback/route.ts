import { NextRequest } from 'next/server'
import {
  MS_AUTH,
  MS_SCOPES,
  idTokenClaims,
  mailSignInReturned,
  microsoftClient,
  msRedirectUri,
  type MailProvider,
} from '@/features/messaging/mailServer'
import { emailSaveMicrosoft } from '@/features/messaging/api'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const MICROSOFT: MailProvider = {
  name: 'Microsoft',
  cookie: 'byk_ms_oauth',
  path: '/api/email/oauth/microsoft',
  failure: 'oauth_error',
  success: email => `oauth_ok=${encodeURIComponent(email)}&via=Microsoft`,
  refused: ({ error, error_description }) => {
    const said = error_description.split(/\r?\n/)[0]
    if (error !== 'access_denied') return `Microsoft said: ${said || error}`
    return /admin/i.test(said)
      ? `Your Microsoft 365 admin must approve MyLogistics first. Microsoft said: ${said}`
      : 'Microsoft sign-in was cancelled'
  },
  client: microsoftClient,
  tokenUrl: `${MS_AUTH}/token`,
  redirectUri: msRedirectUri,
  scope: MS_SCOPES.join(' '),
  mailAllowed: scope => /IMAP\.AccessAsUser\.All/i.test(scope),
  allowMail: 'Microsoft did not grant mail access. Accept all the permissions it asks for, then try again',
  who: token => {
    const claims = idTokenClaims(token.id_token as string)
    return {
      email: String(claims.email || claims.preferred_username || '').toLowerCase(),
      name: (claims.name as string | undefined) || null,
    }
  },
  save: emailSaveMicrosoft,
}

/** Microsoft sends the user back here; we swap the code for a lasting sign-in and save the mailbox. */
export const GET = (req: NextRequest) => mailSignInReturned(req, MICROSOFT)
