'use client'
import { useState } from 'react'
import { Btn, C, Field, Input, Panel, PasswordInput, exo, mono } from '@/shared/ui/kit'
import { useWaSetup } from '../../hooks/useWaSetup'
import { CHECK_LABEL, canSaveKeys, fmtPhone, type Check, type WaSetup } from '../../lib/waScreen'

/** What to do at Meta before the keys can be pasted; the link opens the page of the step */
const STEPS: { text: string; href: string; link: string }[] = [
  {
    text: 'Create an app for WhatsApp and choose or create your business portfolio.',
    href: 'https://developers.facebook.com/apps/',
    link: 'Meta for Developers',
  },
  {
    text: 'Add the phone number of ByKonsol and confirm it by SMS or call. The number must not be in use in the WhatsApp app on a phone. Add a payment method, because Meta charges for alerts.',
    href: 'https://business.facebook.com/wa/manage/phone-numbers/',
    link: 'WhatsApp Manager',
  },
  {
    text: 'Create a System User, give it your app and your WhatsApp account, and generate a token with whatsapp_business_messaging and whatsapp_business_management.',
    href: 'https://business.facebook.com/settings/system-users',
    link: 'Business settings',
  },
  {
    text: 'Copy the Phone number ID and the WhatsApp Business Account ID from API Setup, and the App secret from App settings, Basic. Paste everything below.',
    href: 'https://developers.facebook.com/apps/',
    link: 'My apps',
  },
]

function Copyable({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false)
  const copy = () => {
    navigator.clipboard?.writeText(value)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  return (
    <Field label={label}>
      <div style={{ display: 'flex', gap: 6 }}>
        <Input value={value} readOnly onFocus={e => e.target.select()} />
        <Btn small variant="ghost" onClick={copy}>
          {copied ? 'COPIED' : 'COPY'}
        </Btn>
      </div>
    </Field>
  )
}

function Checks({ saved, checks }: { saved: boolean; checks: Check[] }) {
  return (
    <div role="status" style={{ display: 'flex', flexDirection: 'column', gap: 4, fontFamily: exo, fontSize: 13 }}>
      <div style={{ color: saved ? C.green : C.red }}>
        {saved ? 'Saved. WhatsApp is on for the portal.' : 'Not saved. Correct the lines in red and try again.'}
      </div>
      {checks.map(c => (
        <div key={c.key} style={{ color: c.ok ? C.green : saved ? C.amber : C.red }}>
          <span>{c.ok ? '✓' : '✗'}</span> <span>{CHECK_LABEL[c.key]}</span>
          {c.error && (
            <>
              <span>: </span>
              <span>{c.error}</span>
            </>
          )}
        </div>
      ))}
    </div>
  )
}

/** After saving: the one step at Meta that the app cannot do itself */
function Webhook({ setup }: { setup: WaSetup }) {
  if (!setup.verify_token) return null
  return (
    <>
      <div>
        Last step at Meta: open your app, WhatsApp, Configuration. Paste these two values, press Verify and save, then
        subscribe to the field messages. Without this step phones cannot be linked and replies do not arrive.
      </div>
      <Copyable label="CALLBACK URL" value={setup.webhook} />
      <Copyable label="VERIFY TOKEN" value={setup.verify_token} />
    </>
  )
}

/** Portal Super Admin and Portal Admins: the one ByKonsol number that serves every organization */
export function NumberSetup({
  ready,
  number,
  setup,
  onSaved,
}: {
  ready: boolean
  number: string | null
  setup: WaSetup
  onSaved: () => void
}) {
  const [open, setOpen] = useState(!ready)
  const { f, set, busy, err, answer, save } = useWaSetup(setup, onSaved)
  const keep = ready ? ' (LEAVE EMPTY TO KEEP THE SAVED ONE)' : ''
  return (
    <Panel title={`BYKONSOL WHATSAPP NUMBER · PORTAL SUPER ADMIN · ${ready ? 'ON' : 'NOT SET UP'}`}>
      <div
        style={{
          ...{ padding: '10px 16px 14px', display: 'flex', flexDirection: 'column', gap: 10 },
          ...{ fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.6 },
        }}
      >
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <span style={{ flex: 1 }}>
            {ready
              ? 'One number sends the alerts of every organization.'
              : 'Set this up once. One number sends the alerts of every organization.'}
          </span>
          {number && <span style={{ fontFamily: mono, color: C.text }}>{fmtPhone(number)}</span>}
          <Btn small variant="ghost" onClick={() => setOpen(!open)}>
            {open ? 'HIDE' : ready ? 'CHANGE' : 'SET UP'}
          </Btn>
        </div>
        {open && (
          <>
            <ol
              style={{
                margin: 0,
                paddingLeft: 18,
                listStyle: 'decimal',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              {STEPS.map(s => (
                <li key={s.text}>
                  <span>{s.text}</span>{' '}
                  <a
                    href={s.href}
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: C.blue, textDecoration: 'underline' }}
                  >
                    {s.link}
                  </a>
                </li>
              ))}
            </ol>
            <Field label="PHONE NUMBER ID" required>
              <Input value={f.phone_id} inputMode="numeric" onChange={e => set('phone_id', e.target.value)} />
            </Field>
            <Field label="WHATSAPP BUSINESS ACCOUNT ID" required>
              <Input value={f.account_id} inputMode="numeric" onChange={e => set('account_id', e.target.value)} />
            </Field>
            <Field label={`ACCESS TOKEN${keep}`} required={!ready}>
              <PasswordInput autoComplete="new-password" value={f.token} onChange={e => set('token', e.target.value)} />
            </Field>
            <Field label={`APP SECRET${keep}`} required={!ready}>
              <PasswordInput
                autoComplete="new-password"
                value={f.app_secret}
                onChange={e => set('app_secret', e.target.value)}
              />
            </Field>
            <Field label="6-DIGIT PIN (ONLY FOR A NUMBER THAT IS NOT REGISTERED YET)">
              <Input
                value={f.pin}
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                onChange={e => set('pin', e.target.value.replace(/\D/g, ''))}
              />
            </Field>
            <div>
              <Btn small onClick={save} disabled={busy || !canSaveKeys(f, ready)}>
                {busy ? 'TESTING…' : 'TEST AND SAVE'}
              </Btn>
            </div>
            <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>
              THE KEYS ARE STORED ENCRYPTED AND NEVER SHOWN AGAIN.
            </div>
          </>
        )}
        {err && <div style={{ color: C.red }}>{err}</div>}
        {answer && <Checks saved={answer.saved} checks={answer.checks} />}
        {(open || answer?.saved) && <Webhook setup={setup} />}
      </div>
    </Panel>
  )
}
