'use client'
// A new e-mail address of the signed-in person: the current password, then the 6-digit code that was mailed to it.
import { useState } from 'react'
import { useLocale } from '@/infra/i18n/client'
import { Btn, C, Input, PasswordInput, exo } from '@/shared/ui/kit'
import { post } from '../lib/post'

export default function EmailCodeForm({
  confirmAt = '/api/account/recovery',
  confirmed,
  onDone,
  disabled,
}: {
  /** The route that takes the code; the address itself is always checked by the recovery route */
  confirmAt?: '/api/account/recovery' | '/api/account/email'
  /** What is said when the code was right */
  confirmed: string
  onDone: () => void
  disabled?: boolean
}) {
  const locale = useLocale()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [asked, setAsked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<[string, boolean] | null>(null)

  async function send(url: string, body: object, done: () => void) {
    setBusy(true)
    setMsg(null)
    const r = await post(url, { ...body, language: locale })
    setBusy(false)
    if (r.ok) done()
    else if (r.code === 'mail_off') setMsg(['MyLogistics cannot send emails yet. Please try again later', false])
    else setMsg([r.error || 'Something went wrong. Please try again', false])
  }

  const text = { fontFamily: exo, fontSize: 13, lineHeight: 1.5, color: C.sec }
  return (
    <form
      onSubmit={e => {
        e.preventDefault()
        if (asked)
          send(confirmAt, { code }, () => {
            setAsked(false)
            setCode('')
            setEmail('')
            setPassword('')
            setMsg([confirmed, true])
            onDone()
          })
        else send('/api/account/recovery', { email, password }, () => setAsked(true))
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
  )
}
