'use client'
// My Profile: the e-mail that receives the "forgot password" link of an account that signs in with a username.
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { useLocale } from '@/infra/i18n/client'
import { unread } from '@/shared/lib/answers'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { Btn, C, Input, PasswordInput, Panel, exo } from '@/shared/ui/kit'
import { recoveryMine } from '../data/signup'
import { post } from '../lib/post'

export default function RecoveryEmailPanel({ disabled }: { disabled?: boolean }) {
  const locale = useLocale()
  const [supabase] = useState(() => createClient())
  const [now, setNow] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [asked, setAsked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<[string, boolean] | null>(null)

  const [failed, setFailed] = useState('')
  const load = useCallback(async () => {
    const answer = await recoveryMine(supabase)
    setFailed(unread(answer))
    setNow((answer.data as string | null) || null)
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])

  async function send(body: object, done: () => void) {
    setBusy(true)
    setMsg(null)
    const r = await post('/api/account/recovery', { ...body, language: locale })
    setBusy(false)
    if (r.ok) done()
    else if (r.code === 'mail_off') setMsg(['ByKonsol cannot send emails yet. Please try again later', false])
    else setMsg([r.error || 'Something went wrong. Please try again', false])
  }

  const text = { fontFamily: exo, fontSize: 13, lineHeight: 1.5, color: C.sec }
  return (
    <Panel>
      <div style={{ padding: '16px 18px' }}>
        <div style={{ fontFamily: exo, fontWeight: 700, fontSize: 15, color: C.text, marginBottom: 6 }}>
          RECOVERY E-MAIL
        </div>
        <div style={{ ...text, marginBottom: 14 }}>
          If you forget your password, we send the link to choose a new one to this address.
        </div>
        <NoAnswer why={failed} again={load} />
        {now && (
          <div style={{ ...text, color: C.green, marginBottom: 14 }}>
            <span>Confirmed</span>: <span translate="no">{now}</span>
          </div>
        )}
        <form
          onSubmit={e => {
            e.preventDefault()
            if (asked)
              send({ code }, () => {
                setAsked(false)
                setCode('')
                setEmail('')
                setPassword('')
                setMsg(['Your recovery e-mail is confirmed', true])
                load()
              })
            else send({ email, password }, () => setAsked(true))
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 420 }}
        >
          {asked ? (
            <>
              <div style={text}>
                <span>We sent a 6-digit code to</span> <span translate="no">{email}</span>
              </div>
              <Input
                aria-label="Code"
                placeholder="Code"
                dir="ltr"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={7}
                value={code}
                onChange={e => setCode(e.target.value.replace(/[^0-9 ]/g, ''))}
                required
              />
            </>
          ) : (
            <>
              <Input
                type="email"
                aria-label="E-mail address"
                placeholder="E-mail address"
                dir="ltr"
                autoComplete="email"
                value={email}
                disabled={disabled}
                onChange={e => setEmail(e.target.value)}
                required
              />
              <PasswordInput
                aria-label="Current password"
                placeholder="Current password"
                autoComplete="current-password"
                value={password}
                disabled={disabled}
                onChange={e => setPassword(e.target.value)}
              />
            </>
          )}
          {msg && (
            <div role="status" style={{ ...text, color: msg[1] ? C.green : C.red }}>
              {msg[0]}
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            {asked && (
              <Btn small variant="ghost" color={C.sec} disabled={busy} onClick={() => setAsked(false)}>
                CANCEL
              </Btn>
            )}
            <Btn small type="submit" color={C.green} disabled={busy || disabled}>
              {asked ? 'CONFIRM' : 'SEND CODE'}
            </Btn>
          </div>
        </form>
      </div>
    </Panel>
  )
}
