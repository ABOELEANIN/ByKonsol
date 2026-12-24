'use client'

import { useState } from 'react'
import { exo, C, Drawer, Btn, Field, Input, Select } from '@/shared/ui/kit'
import { useConnectForm } from '../hooks/useConnectForm'
import { firstWay, type Func, type Kind, type Mailbox, type Way } from '../lib/emailSetup'
import { ImapForm } from './emailSetup/ImapForm'
import { GoogleNote, MicrosoftNote } from './emailSetup/SignInNote'

type Props = {
  kind: Kind
  func?: Func
  mailbox?: Mailbox | null
  defaultEmail: string
  googleReady: boolean
  microsoftReady: boolean
  onClose: () => void
  onSaved: () => void
}
type Form = ReturnType<typeof useConnectForm>
type WayProps = Props & { provider: Way; form: Form }

/** The button that goes on, for the chosen way to connect */
function GoOn({ provider, form, kind, func, googleReady, microsoftReady }: WayProps) {
  const { email, busy } = form
  const goGoogle = () => {
    window.location.href = `/api/email/oauth/google/start?kind=${kind}${func ? `&function=${func.id}` : ''}`
  }
  const goMicrosoft = () => {
    window.location.href = `/api/email/oauth/microsoft/start?kind=${kind}${func ? `&function=${func.id}` : ''}${email.includes('@') ? `&hint=${encodeURIComponent(email.trim())}` : ''}`
  }

  return (
    <>
      {provider === 'imap' && (
        <Btn variant="ghost" onClick={form.runTest} disabled={!form.canTest}>
          {busy === 'test' ? 'TESTING…' : 'TEST CONNECTION'}
        </Btn>
      )}
      {provider === 'imap' && (
        <Btn onClick={form.save} disabled={!form.canSave}>
          {busy === 'save' ? 'SAVING…' : 'SAVE & START SYNC'}
        </Btn>
      )}
      {provider === 'gmail-oauth' && (
        <Btn onClick={goGoogle} disabled={!googleReady}>
          CONTINUE TO GOOGLE
        </Btn>
      )}
      {provider === 'outlook-oauth' && (
        <Btn onClick={goMicrosoft} disabled={!microsoftReady}>
          CONTINUE TO MICROSOFT
        </Btn>
      )}
    </>
  )
}
/** What the chosen way needs: a sign-in at the provider, or the mail servers */
function Details({ provider, form, kind, func, mailbox, googleReady, microsoftReady }: WayProps) {
  if (provider === 'gmail-oauth') return <GoogleNote ready={googleReady} {...{ kind, func, mailbox }} />
  if (provider === 'outlook-oauth') return <MicrosoftNote ready={microsoftReady} {...{ kind, func, mailbox }} />
  return <ImapForm {...{ form, kind, func }} />
}
const waysOf = ({ googleReady, microsoftReady }: Props) => [
  { value: 'imap', label: 'IMAP / SMTP (works with any provider)' },
  {
    value: 'gmail-oauth',
    label: googleReady ? 'Sign in with Google (Gmail and Google Workspace)' : 'Sign in with Google — not set up yet',
  },
  {
    value: 'outlook-oauth',
    label: microsoftReady
      ? 'Sign in with Microsoft (Outlook.com and Microsoft 365)'
      : 'Sign in with Microsoft — not set up yet',
  },
]

export function ConnectDrawer(p: Props) {
  const { kind, func, mailbox, defaultEmail, onClose } = p
  const form = useConnectForm(p)
  const { email, err, reconnect } = form
  const [provider, setProvider] = useState(() =>
    firstWay(mailbox, defaultEmail, { google: p.googleReady, microsoft: p.microsoftReady }),
  )
  return (
    <Drawer
      open
      onClose={onClose}
      kicker={kind === 'personal' ? 'MY EMAIL · PRIVATE' : `SHARED MAILBOX · ${func?.name?.toUpperCase()}`}
      title={reconnect ? 'Reconnect mailbox' : 'Connect a mailbox'}
      width={520}
      footer={
        <>
          <Btn variant="ghost" onClick={onClose}>
            CANCEL
          </Btn>
          <GoOn {...p} provider={provider} form={form} />
        </>
      }
    >
      {kind === 'personal' && (
        <div style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>This inbox is private — only you can see it.</div>
      )}
      <Field label="EMAIL ADDRESS" required>
        <Input
          value={email}
          onChange={e => form.setEmail(e.target.value)}
          onBlur={form.emailDone}
          placeholder={kind === 'shared' ? 'fou@yourcompany.com' : 'you@yourcompany.com'}
        />
      </Field>
      <Field label="HOW TO CONNECT">
        <Select value={provider} onChange={v => setProvider(v as Way)} options={waysOf(p)} />
      </Field>
      <Details {...p} provider={provider} form={form} />
      {err && <div style={{ fontFamily: exo, fontSize: 13, color: C.red }}>{err}</div>}
    </Drawer>
  )
}
