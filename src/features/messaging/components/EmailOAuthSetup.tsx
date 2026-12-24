'use client'

import { useMemo, useState, useEffect } from 'react'
import { createClient } from '@/infra/supabase/client'
import { setOauthClient } from '../data/messaging'
import { errMsg, C, Panel, exo, Btn, Field, Input, PasswordInput, mono } from '@/shared/ui/kit'

/** Portal Super Admin only: the Google Cloud / Microsoft Entra app that powers one-click sign-in for every company. */
export function OAuthSetup({
  provider,
  status,
  onSaved,
  onError,
}: {
  provider: 'google' | 'microsoft'
  status: { ready: boolean; client_id: string | null }
  onSaved: () => void
  onError: (m: string) => void
}) {
  const supabase = useMemo(() => createClient(), [])
  const [open, setOpen] = useState(false)
  const [id, setId] = useState(status.client_id || '')
  const [secret, setSecret] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    setId(status.client_id || '')
  }, [status.client_id])
  const g = provider === 'google'
  const redirect = typeof window === 'undefined' ? '' : `${window.location.origin}/api/email/oauth/${provider}/callback`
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
  const a = (href: string, t: string) => (
    <a href={href} target="_blank" rel="noreferrer" style={{ color: C.blue }}>
      {t}
    </a>
  )
  const steps = g
    ? [
        <>
          Open {a('https://console.cloud.google.com/apis/credentials/consent', 'Google Cloud → OAuth consent screen')}{' '}
          (create a project if asked). Choose <b>External</b>, app name <b translate="no">ByKonsol</b>, your support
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
          <b>Create credentials → OAuth client ID</b> → type <b>Web application</b>. Under{' '}
          <b>Authorised redirect URIs</b> add the address below, then create.
        </>,
        <>
          Copy the <b>Client ID</b> and <b>Client secret</b> into the fields below and save.
        </>,
      ]
    : [
        <>
          Open{' '}
          {a(
            'https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade',
            'Microsoft Entra → App registrations',
          )}{' '}
          (or Azure portal → App registrations) → <b>New registration</b>. Name <b translate="no">ByKonsol</b>.
        </>,
        <>
          Supported account types: <b>Accounts in any organizational directory and personal Microsoft accounts</b>.
          Redirect URI: platform <b>Web</b>, paste the address below. Register.
        </>,
        <>
          <b>API permissions → Add a permission → Microsoft Graph → Delegated</b>: tick{' '}
          <code>IMAP.AccessAsUser.All</code>, <code>SMTP.Send</code>, <code>offline_access</code>, <code>openid</code>,{' '}
          <code>email</code>, <code>profile</code>. Add, then <b>Grant admin consent</b> if you manage the Microsoft 365
          organization.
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
          {a('https://admin.microsoft.com/#/users', 'Microsoft 365 admin centre')} (Users → the user → Mail → Manage
          email apps).
        </>,
      ]
  return (
    <Panel title={`${g ? 'GOOGLE' : 'MICROSOFT'} SIGN-IN · PORTAL SUPER ADMIN · ${status.ready ? 'ON' : 'NOT SET UP'}`}>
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
          <span style={{ flex: 1 }}>
            {status.ready
              ? `Users can connect ${g ? 'Gmail and Google Workspace' : 'Outlook.com and Microsoft 365'} mailboxes with one click, no app password needed.`
              : `Set this up once so users can connect ${g ? 'Gmail' : 'Outlook and Microsoft 365'} with one click instead of an app password.`}
          </span>
          <Btn small variant="ghost" onClick={() => setOpen(!open)}>
            {open ? 'HIDE' : status.ready ? 'CHANGE' : 'SET UP'}
          </Btn>
        </div>
        {open && (
          <>
            <ol
              style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6, lineHeight: 1.5 }}
            >
              {steps.map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ol>
            <Field label={`REDIRECT URI TO PASTE IN ${g ? 'GOOGLE' : 'MICROSOFT'}`}>
              <div style={{ display: 'flex', gap: 6 }}>
                <Input value={redirect} readOnly onFocus={e => e.target.select()} />
                <Btn
                  small
                  variant="ghost"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(redirect)
                    } catch {
                      return // not copied: the address stays there to be copied by hand
                    }
                    setCopied(true)
                    setTimeout(() => setCopied(false), 1500)
                  }}
                >
                  {copied ? 'COPIED' : 'COPY'}
                </Btn>
              </div>
            </Field>
            <Field label={g ? 'CLIENT ID' : 'APPLICATION (CLIENT) ID'} required>
              <Input
                value={id}
                onChange={e => setId(e.target.value)}
                placeholder={g ? '1234-abc.apps.googleusercontent.com' : '1234abcd-12ab-34cd-56ef-1234567890ab'}
              />
            </Field>
            <Field
              label={
                status.ready
                  ? 'CLIENT SECRET (LEAVE EMPTY TO KEEP THE SAVED ONE)'
                  : g
                    ? 'CLIENT SECRET'
                    : 'CLIENT SECRET VALUE'
              }
              required={!status.ready}
            >
              <PasswordInput
                eyeName="Show"
                autoComplete="new-password"
                value={secret}
                onChange={e => setSecret(e.target.value)}
              />
            </Field>
            <div style={{ display: 'flex', gap: 6 }}>
              <Btn small onClick={save} disabled={busy || !id.trim() || (!status.ready && !secret.trim())}>
                {busy ? 'SAVING…' : 'SAVE'}
              </Btn>
            </div>
            <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>
              THE SECRET IS STORED ENCRYPTED AND NEVER SHOWN AGAIN.
            </div>
          </>
        )}
      </div>
    </Panel>
  )
}
