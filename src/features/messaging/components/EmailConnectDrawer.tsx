'use client'

import { useMemo, useState, useEffect } from 'react'
import { createClient } from '@/infra/supabase/client'
import { errMsg, exo, C, Drawer, Btn, Field, Input, Select, mono } from '@/shared/ui/kit'
import { emailSaveImap, emailSyncNow } from '../data/messaging'
import { PRESETS } from './emailSetupShared'
import type { Kind, Func, Mailbox } from './emailSetupShared'

/** Result of one side (IMAP or SMTP) of the connection test. */
type TestPart = { ok: boolean; error?: string } | null | undefined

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
  const supabase = useMemo(() => createClient(), [])
  const reconnect = !!mailbox?.is_active
  const guess = (email: string) =>
    /@gmail\.com$/i.test(email) ? 'gmail' : /@(outlook|hotmail|live)\./i.test(email) ? 'outlook' : 'custom'
  const [email, setEmail] = useState(mailbox?.email_address || defaultEmail)
  const [provider, setProvider] = useState<'imap' | 'gmail-oauth' | 'outlook-oauth'>(
    googleReady && (mailbox ? mailbox.provider === 'gmail' : /@gmail\.com$/i.test(defaultEmail))
      ? 'gmail-oauth'
      : microsoftReady &&
          (mailbox ? mailbox.provider === 'outlook' : /@(outlook|hotmail|live|msn)\./i.test(defaultEmail))
        ? 'outlook-oauth'
        : 'imap',
  )
  const goGoogle = () => {
    window.location.href = `/api/email/oauth/google/start?kind=${kind}${func ? `&function=${func.id}` : ''}`
  }
  const goMicrosoft = () => {
    window.location.href = `/api/email/oauth/microsoft/start?kind=${kind}${func ? `&function=${func.id}` : ''}${email.includes('@') ? `&hint=${encodeURIComponent(email.trim())}` : ''}`
  }
  const [preset, setPreset] = useState(mailbox ? 'custom' : guess(defaultEmail))
  const [f, setF] = useState({
    imap_host: mailbox?.imap_host || '',
    imap_port: String(mailbox?.imap_port || 993),
    imap_ssl: mailbox?.imap_use_ssl ?? true,
    smtp_host: mailbox?.smtp_host || '',
    smtp_port: String(mailbox?.smtp_port || 465),
    smtp_ssl: mailbox?.smtp_use_ssl ?? true,
    username: mailbox?.username || '',
    password: '',
    display_name: mailbox?.display_name || '',
  })
  const [test, setTest] = useState<{ ok: boolean; imap: TestPart; smtp: TestPart } | null>(null)
  const [busy, setBusy] = useState<'' | 'test' | 'save'>('')
  const [err, setErr] = useState('')

  const applyPreset = (key: string, mail = email) => {
    setPreset(key)
    const p = PRESETS.find(x => x.key === key)!
    const domain = mail.split('@')[1] || ''
    setF(v => ({
      ...v,
      imap_host: p.imap[0] || (domain ? `mail.${domain}` : v.imap_host),
      imap_port: String(p.imap[1]),
      imap_ssl: p.imap[2],
      smtp_host: p.smtp[0] || (domain ? `mail.${domain}` : v.smtp_host),
      smtp_port: String(p.smtp[1]),
      smtp_ssl: p.smtp[2],
    }))
    setTest(null)
  }
  useEffect(() => {
    if (!mailbox) applyPreset(guess(defaultEmail), defaultEmail)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- fills the empty form once; later changes are the person's own
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => {
    setF(x => ({ ...x, [k]: v }))
    setTest(null)
  }
  const note = PRESETS.find(p => p.key === preset)?.note

  const body = () => ({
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

  const runTest = async () => {
    setErr('')
    setBusy('test')
    try {
      const r = await fetch('/api/email/test', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body()),
      })
      const j = await r.json()
      if (!r.ok && j.error) setErr(j.error)
      else setTest(j)
    } catch (e) {
      setErr(errMsg(e))
    }
    setBusy('')
  }
  const save = async () => {
    setErr('')
    setBusy('save')
    const b = body()
    const { data, error } = await emailSaveImap(supabase, {
      p_kind: kind,
      p_function: func?.id || null,
      p_email: b.email,
      p_imap_host: b.imap_host,
      p_imap_port: b.imap_port,
      p_imap_ssl: b.imap_ssl,
      p_smtp_host: b.smtp_host,
      p_smtp_port: b.smtp_port,
      p_smtp_ssl: b.smtp_ssl,
      p_username: b.username,
      p_password: f.password || null,
      p_display_name: f.display_name || null,
    })
    if (error) {
      setErr(errMsg(error))
      setBusy('')
      return
    }
    await emailSyncNow(supabase, { p_kind: kind, p_mailbox: data })
    setBusy('')
    onSaved()
  }

  const canTest = email.includes('@') && f.imap_host && f.smtp_host && f.password
  const canSave =
    provider === 'imap' && email.includes('@') && f.imap_host && f.smtp_host && (f.password ? test?.ok : reconnect)
  const res = (label: string, r: TestPart) =>
    r && (
      <div style={{ fontFamily: exo, fontSize: 13, color: r.ok ? C.green : C.red }}>
        {r.ok ? `✓ ${label} works` : `✗ ${r.error}`}
      </div>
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
          {provider === 'imap' && (
            <Btn variant="ghost" onClick={runTest} disabled={!canTest || !!busy}>
              {busy === 'test' ? 'TESTING…' : 'TEST CONNECTION'}
            </Btn>
          )}
          {provider === 'imap' && (
            <Btn onClick={save} disabled={!canSave || !!busy}>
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
          onChange={e => {
            setEmail(e.target.value)
            setTest(null)
          }}
          onBlur={() => !mailbox && applyPreset(guess(email))}
          placeholder={kind === 'shared' ? 'fou@yourcompany.com' : 'you@yourcompany.com'}
        />
      </Field>
      <Field label="HOW TO CONNECT">
        <Select
          value={provider}
          onChange={v => setProvider(v as typeof provider)}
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
      {provider === 'gmail-oauth' ? (
        googleReady ? (
          <div
            style={{
              fontFamily: exo,
              fontSize: 13,
              color: C.sec,
              lineHeight: 1.55,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div>
              Press <b>Continue to Google</b>, choose the{' '}
              {kind === 'shared'
                ? `Gmail account for ${func?.name || 'this function'}`
                : 'Gmail account you want in ByKonsol'}
              , and allow access. No password is stored; you can remove access any time in your Google account.
            </div>
            <div>
              Google asks to let ByKonsol <b>read, compose, send and delete</b> email. That is the only permission Gmail
              offers for reading mail and keeping folders in step; ByKonsol does not delete your mail.
            </div>
            {mailbox?.is_active && mailbox.email_address && (
              <div>
                Connected now: <b>{mailbox.email_address}</b>. Signing in with a different Google account replaces it.
              </div>
            )}
          </div>
        ) : (
          <div style={{ fontFamily: exo, fontSize: 13, color: C.amber }}>
            The Portal Super Admin needs to switch on Google sign-in at the top of Email Setup. Until then, use IMAP /
            SMTP with an app password.
          </div>
        )
      ) : provider === 'outlook-oauth' ? (
        microsoftReady ? (
          <div
            style={{
              fontFamily: exo,
              fontSize: 13,
              color: C.sec,
              lineHeight: 1.55,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div>
              Press <b>Continue to Microsoft</b>, sign in with the{' '}
              {kind === 'shared'
                ? `mailbox for ${func?.name || 'this function'}`
                : 'Outlook or Microsoft 365 account you want in ByKonsol'}
              , and accept. No password is stored; access can be removed any time from the Microsoft account.
            </div>
            <div>
              For an organization (Microsoft 365) mailbox: if Microsoft says an admin must approve, your IT admin
              approves ByKonsol once. Sending also needs <b>Authenticated SMTP</b> switched on for the mailbox; ByKonsol
              tells you plainly if it is off.
            </div>
            {mailbox?.is_active && mailbox.email_address && (
              <div>
                Connected now: <b>{mailbox.email_address}</b>. Signing in with a different account replaces it.
              </div>
            )}
          </div>
        ) : (
          <div style={{ fontFamily: exo, fontSize: 13, color: C.amber }}>
            The Portal Super Admin needs to switch on Microsoft sign-in at the top of Email Setup. Until then, use IMAP
            / SMTP with an app password.
          </div>
        )
      ) : (
        <>
          <Field label="PROVIDER">
            <Select
              value={preset}
              onChange={v => applyPreset(v)}
              options={PRESETS.map(p => ({ value: p.key, label: p.label }))}
            />
          </Field>
          {note && (
            <div
              style={{
                fontFamily: exo,
                fontSize: 13,
                color: C.sec,
                background: C.bg,
                border: `1px solid ${C.border}`,
                borderRadius: 6,
                padding: '8px 12px',
              }}
            >
              {note}
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 90px 80px', gap: 10, alignItems: 'end' }}>
            <Field label="INCOMING SERVER (IMAP)" required>
              <Input
                value={f.imap_host}
                onChange={e => set('imap_host', e.target.value)}
                placeholder="mail.yourcompany.com"
              />
            </Field>
            <Field label="PORT">
              <Input value={f.imap_port} onChange={e => set('imap_port', e.target.value.replace(/\D/g, ''))} />
            </Field>
            <Field label="SSL">
              <Select
                value={f.imap_ssl ? 'on' : 'off'}
                onChange={v => set('imap_ssl', v === 'on')}
                options={[
                  { value: 'on', label: 'On' },
                  { value: 'off', label: 'Off' },
                ]}
              />
            </Field>
            <Field label="OUTGOING SERVER (SMTP)" required>
              <Input
                value={f.smtp_host}
                onChange={e => set('smtp_host', e.target.value)}
                placeholder="mail.yourcompany.com"
              />
            </Field>
            <Field label="PORT">
              <Input value={f.smtp_port} onChange={e => set('smtp_port', e.target.value.replace(/\D/g, ''))} />
            </Field>
            <Field label="SSL">
              <Select
                value={f.smtp_ssl ? 'on' : 'off'}
                onChange={v => set('smtp_ssl', v === 'on')}
                options={[
                  { value: 'on', label: 'On' },
                  { value: 'off', label: 'Off (STARTTLS)' },
                ]}
              />
            </Field>
          </div>
          <Field label="USERNAME (USUALLY THE EMAIL ADDRESS)">
            <Input
              value={f.username}
              onChange={e => set('username', e.target.value)}
              placeholder={email || 'same as email'}
            />
          </Field>
          <Field
            label={reconnect ? 'PASSWORD (LEAVE EMPTY TO KEEP THE SAVED ONE)' : 'PASSWORD OR APP PASSWORD'}
            required={!reconnect}
          >
            <Input
              type="password"
              autoComplete="new-password"
              value={f.password}
              onChange={e => set('password', e.target.value)}
            />
          </Field>
          <Field label="SENDER NAME (OPTIONAL)">
            <Input
              value={f.display_name}
              onChange={e => set('display_name', e.target.value)}
              placeholder={kind === 'shared' ? `${func?.name || ''} team` : 'Your name'}
            />
          </Field>
          <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>
            THE PASSWORD IS STORED ENCRYPTED AND IS NEVER SHOWN AGAIN. TEST THE CONNECTION BEFORE SAVING.
          </div>
          {test && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {res('Reading mail (IMAP)', test.imap)}
              {res('Sending mail (SMTP)', test.smtp)}
            </div>
          )}
        </>
      )}
      {err && <div style={{ fontFamily: exo, fontSize: 13, color: C.red }}>{err}</div>}
    </Drawer>
  )
}
