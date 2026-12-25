'use client'

import { useMemo, useState, useEffect } from 'react'
import { createClient } from '@/infra/supabase/client'
import { setOauthClient } from '../data/messaging'
import { errMsg, C, Panel, exo, Btn, Field, Input, PasswordInput, mono } from '@/shared/ui/kit'
import { Copyable } from './Copyable'

const a = (href: string, t: string) => (
  <a href={href} target="_blank" rel="noreferrer" style={{ color: C.blue }}>
    {t}
  </a>
)

/** What is told and asked for each of the two providers */
const PROVIDERS = {
  google: {
    name: 'GOOGLE',
    ready: 'Users can connect Gmail and Google Workspace mailboxes with one click, no app password needed.',
    todo: 'Set this up once so users can connect Gmail with one click instead of an app password.',
    id: 'CLIENT ID',
    example: '1234-abc.apps.googleusercontent.com',
    secret: 'CLIENT SECRET',
    steps: [
      <>
        Open {a('https://console.cloud.google.com/apis/credentials/consent', 'Google Cloud → OAuth consent screen')}{' '}
        (create a project if asked). Choose <b>External</b>, app name <b translate="no">MyLogistics</b>, your support
        email, then save.
      </>,
      <>
        Under <b>Data access / Scopes</b>, add <code>https://mail.google.com/</code>. Under <b>Audience</b>, add the
        Gmail addresses that will connect as test users (or publish the app).
      </>,
      <>
        Open {a('https://console.cloud.google.com/apis/library/gmail.googleapis.com', 'Gmail API')} and press{' '}
        <b>Enable</b>.
      </>,
      <>
        Open {a('https://console.cloud.google.com/apis/credentials', 'Credentials')} →{' '}
        <b>Create credentials → OAuth client ID</b> → type <b>Web application</b>. Under <b>Authorised redirect URIs</b>{' '}
        add the address below, then create.
      </>,
      <>
        Copy the <b>Client ID</b> and <b>Client secret</b> into the fields below and save.
      </>,
    ],
  },
  microsoft: {
    name: 'MICROSOFT',
    ready: 'Users can connect Outlook.com and Microsoft 365 mailboxes with one click, no app password needed.',
    todo: 'Set this up once so users can connect Outlook and Microsoft 365 with one click instead of an app password.',
    id: 'APPLICATION (CLIENT) ID',
    example: '1234abcd-12ab-34cd-56ef-1234567890ab',
    secret: 'CLIENT SECRET VALUE',
    steps: [
      <>
        Open{' '}
        {a(
          'https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade',
          'Microsoft Entra → App registrations',
        )}{' '}
        (or Azure portal → App registrations) → <b>New registration</b>. Name <b translate="no">MyLogistics</b>.
      </>,
      <>
        Supported account types: <b>Accounts in any organizational directory and personal Microsoft accounts</b>.
        Redirect URI: platform <b>Web</b>, paste the address below. Register.
      </>,
      <>
        <b>API permissions → Add a permission → Microsoft Graph → Delegated</b>: tick <code>IMAP.AccessAsUser.All</code>
        , <code>SMTP.Send</code>, <code>offline_access</code>, <code>openid</code>, <code>email</code>,{' '}
        <code>profile</code>. Add, then <b>Grant admin consent</b> if you manage the Microsoft 365 organization.
      </>,
      <>
        <b>Certificates &amp; secrets → New client secret</b> (24 months). Copy its <b>Value</b> straight away;
        Microsoft shows it once.
      </>,
      <>
        From <b>Overview</b>, copy the <b>Application (client) ID</b>. Paste both below and save.
      </>,
      <>
        For Microsoft 365 mailboxes, sending also needs <b>Authenticated SMTP</b> switched on per mailbox in the{' '}
        {a('https://admin.microsoft.com/#/users', 'Microsoft 365 admin centre')} (Users → the user → Mail → Manage email
        apps).
      </>,
    ],
  },
}

type Props = {
  provider: 'google' | 'microsoft'
  status: { ready: boolean; client_id: string | null }
  onSaved: () => void
  onError: (m: string) => void
}
/** The id and the secret of the app, and how they are saved */
function useOAuthApp({ provider, status, onSaved, onError }: Props) {
  const supabase = useMemo(() => createClient(), [])
  const [open, setOpen] = useState(false)
  const [id, setId] = useState(status.client_id || '')
  const [secret, setSecret] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setId(status.client_id || '')
  }, [status.client_id])
  const save = async () => {
    setBusy(true)
    const { error } = await setOauthClient(supabase, provider, {
      p_client_id: id.trim(),
      p_client_secret: secret.trim() || null,
    })
    setBusy(false)
    if (error) onError(errMsg(error))
    else {
      setSecret('')
      setOpen(false)
      onSaved()
    }
  }
  const incomplete = !id.trim() || (!status.ready && !secret.trim())
  return { open, setOpen, id, setId, secret, setSecret, save, busy, incomplete }
}

type StepsProps = { provider: Props['provider']; ready: boolean; app: ReturnType<typeof useOAuthApp> }
function Steps({ provider, ready, app: { id, setId, secret, setSecret, save, busy, incomplete } }: StepsProps) {
  const t = PROVIDERS[provider]
  const redirect = typeof window === 'undefined' ? '' : `${window.location.origin}/api/email/oauth/${provider}/callback`
  return (
    <>
      <ol
        style={{ margin: 0, paddingInlineStart: 18, display: 'flex', flexDirection: 'column', gap: 6, lineHeight: 1.5 }}
      >
        {t.steps.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ol>
      <Copyable label={`REDIRECT URI TO PASTE IN ${t.name}`} value={redirect} />
      <Field label={t.id} required>
        <Input value={id} onChange={e => setId(e.target.value)} placeholder={t.example} />
      </Field>
      <Field label={ready ? 'CLIENT SECRET (LEAVE EMPTY TO KEEP THE SAVED ONE)' : t.secret} required={!ready}>
        <PasswordInput
          eyeName="Show"
          autoComplete="new-password"
          value={secret}
          onChange={e => setSecret(e.target.value)}
        />
      </Field>
      <div style={{ display: 'flex', gap: 6 }}>
        <Btn small onClick={save} disabled={busy || incomplete}>
          {busy ? 'SAVING…' : 'SAVE'}
        </Btn>
      </div>
      <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>
        THE SECRET IS STORED ENCRYPTED AND NEVER SHOWN AGAIN.
      </div>
    </>
  )
}

/** Portal Super Admin only: the Google Cloud / Microsoft Entra app that powers one-click sign-in for every company. */
export function OAuthSetup(p: Props) {
  const { provider } = p
  const { ready } = p.status
  const app = useOAuthApp(p)
  const { open, setOpen } = app
  const t = PROVIDERS[provider]
  const change = ready ? 'CHANGE' : 'SET UP'
  return (
    <Panel title={`${t.name} SIGN-IN · PORTAL SUPER ADMIN · ${ready ? 'ON' : 'NOT SET UP'}`}>
      <div
        style={{
          padding: '10px 16px 14px',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          fontFamily: exo,
          fontSize: 13,
          color: C.sec,
        }}
      >
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <span style={{ flex: 1 }}>{ready ? t.ready : t.todo}</span>
          <Btn small variant="ghost" onClick={() => setOpen(!open)}>
            {open ? 'HIDE' : change}
          </Btn>
        </div>
        {open && <Steps provider={provider} ready={ready} app={app} />}
      </div>
    </Panel>
  )
}
