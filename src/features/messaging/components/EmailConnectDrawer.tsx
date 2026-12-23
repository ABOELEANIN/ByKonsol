'use client'

import { useState } from 'react'
import { exo, C, Drawer, Btn, Field, Input, Select } from '@/shared/ui/kit'
import { useConnectForm } from '../hooks/useConnectForm'
import { firstWay, type Func, type Kind, type Mailbox, type Way } from '../lib/emailSetup'
import { ImapForm } from './emailSetup/ImapForm'
import { GoogleNote, MicrosoftNote } from './emailSetup/SignInNote'

export function ConnectDrawer({
  kind,
  func,
  mailbox,
  defaultEmail,
  googleReady,
  microsoftReady,
  onClose,
  onSaved,
}: {
  kind: Kind
  func?: Func
  mailbox?: Mailbox | null
  defaultEmail: string
  googleReady: boolean
  microsoftReady: boolean
  onClose: () => void
  onSaved: () => void
}) {
  const form = useConnectForm({ kind, func, mailbox, defaultEmail, onSaved })
  const { email, busy, err, reconnect } = form
  const [provider, setProvider] = useState(() =>
    firstWay(mailbox, defaultEmail, { google: googleReady, microsoft: microsoftReady }),
  )
  const goGoogle = () => {
    window.location.href = `/api/email/oauth/google/start?kind=${kind}${func ? `&function=${func.id}` : ''}`
  }
  const goMicrosoft = () => {
    window.location.href = `/api/email/oauth/microsoft/start?kind=${kind}${func ? `&function=${func.id}` : ''}${email.includes('@') ? `&hint=${encodeURIComponent(email.trim())}` : ''}`
  }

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
        <Select
          value={provider}
          onChange={v => setProvider(v as Way)}
          options={[
            { value: 'imap', label: 'IMAP / SMTP (works with any provider)' },
            {
              value: 'gmail-oauth',
              label: googleReady
                ? 'Sign in with Google (Gmail and Google Workspace)'
                : 'Sign in with Google — not set up yet',
            },
            {
              value: 'outlook-oauth',
              label: microsoftReady
                ? 'Sign in with Microsoft (Outlook.com and Microsoft 365)'
                : 'Sign in with Microsoft — not set up yet',
            },
          ]}
        />
      </Field>
      {provider === 'gmail-oauth' && <GoogleNote ready={googleReady} {...{ kind, func, mailbox }} />}
      {provider === 'outlook-oauth' && <MicrosoftNote ready={microsoftReady} {...{ kind, func, mailbox }} />}
      {provider === 'imap' && <ImapForm {...{ form, kind, func }} />}
      {err && <div style={{ fontFamily: exo, fontSize: 13, color: C.red }}>{err}</div>}
    </Drawer>
  )
}
