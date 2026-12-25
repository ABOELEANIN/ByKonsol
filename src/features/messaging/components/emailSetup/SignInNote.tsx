import { C, exo } from '@/shared/ui/kit'
import type { Func, Kind, Mailbox } from '../../lib/emailSetup'

const TEXT = {
  fontFamily: exo,
  fontSize: 13,
  color: C.sec,
  lineHeight: 1.55,
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
} as const

interface Note {
  ready: boolean
  kind: Kind
  func?: Func
  mailbox?: Mailbox | null
}

/** What happens at the sign-in of Google, or that it is not set up yet */
export function GoogleNote({ ready, kind, func, mailbox }: Note) {
  if (!ready)
    return (
      <div style={{ fontFamily: exo, fontSize: 13, color: C.amber }}>
        The Portal Super Admin needs to switch on Google sign-in at the top of Email Setup. Until then, use IMAP / SMTP
        with an app password.
      </div>
    )
  return (
    <div style={TEXT}>
      <div>
        Press <b>Continue to Google</b>, choose the{' '}
        {kind === 'shared'
          ? `Gmail account for ${func?.name || 'this function'}`
          : 'Gmail account you want in MyLogistics'}
        , and allow access. No password is stored; you can remove access any time in your Google account.
      </div>
      <div>
        Google asks to let MyLogistics <b>read, compose, send and delete</b> email. That is the only permission Gmail
        offers for reading mail and keeping folders in step; MyLogistics does not delete your mail.
      </div>
      {mailbox?.is_active && mailbox.email_address && (
        <div>
          Connected now: <b>{mailbox.email_address}</b>. Signing in with a different Google account replaces it.
        </div>
      )}
    </div>
  )
}

/** What happens at the sign-in of Microsoft, or that it is not set up yet */
export function MicrosoftNote({ ready, kind, func, mailbox }: Note) {
  if (!ready)
    return (
      <div style={{ fontFamily: exo, fontSize: 13, color: C.amber }}>
        The Portal Super Admin needs to switch on Microsoft sign-in at the top of Email Setup. Until then, use IMAP /
        SMTP with an app password.
      </div>
    )
  return (
    <div style={TEXT}>
      <div>
        Press <b>Continue to Microsoft</b>, sign in with the{' '}
        {kind === 'shared'
          ? `mailbox for ${func?.name || 'this function'}`
          : 'Outlook or Microsoft 365 account you want in MyLogistics'}
        , and accept. No password is stored; access can be removed any time from the Microsoft account.
      </div>
      <div>
        For an organization (Microsoft 365) mailbox: if Microsoft says an admin must approve, your IT admin approves
        MyLogistics once. Sending also needs <b>Authenticated SMTP</b> switched on for the mailbox; MyLogistics tells
        you plainly if it is off.
      </div>
      {mailbox?.is_active && mailbox.email_address && (
        <div>
          Connected now: <b>{mailbox.email_address}</b>. Signing in with a different account replaces it.
        </div>
      )}
    </div>
  )
}
