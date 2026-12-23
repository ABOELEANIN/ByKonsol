'use client'
// MY PROFILE: change the own password.
import { useState } from 'react'
import { Btn, C, Panel, exo } from '@/shared/ui/kit'
import { strengthOf, type Profile } from '../lib/profile'
import { CardTitle, TextInput, when } from './ProfileParts'
import { useOwnPassword } from './useProfile'

function Strength({ password }: { password: string }) {
  const st = strengthOf(password)
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
      <div style={{ flex: 1, height: 4, borderRadius: 2, background: C.border, overflow: 'hidden' }}>
        <div style={{ width: `${st.percent}%`, height: '100%', background: st.color }} />
      </div>
      <span style={{ fontFamily: exo, fontSize: 12, color: st.color }}>{st.word}</span>
    </div>
  )
}

function Tick({ on, onTick, children }: { on: boolean; onTick: (on: boolean) => void; children: string }) {
  return (
    <label
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        fontFamily: exo,
        fontSize: 13,
        color: C.text,
        cursor: 'pointer',
      }}
    >
      <input type="checkbox" checked={on} onChange={e => onTick(e.target.checked)} /> {children}
    </label>
  )
}

export function PasswordCard({
  p,
  readOnly,
  flash,
  onChanged,
}: {
  p: Profile
  readOnly: boolean
  flash: (message: string, ok?: boolean) => void
  onChanged: () => void
}) {
  const w = useOwnPassword(flash, onChanged)
  const [show, setShow] = useState(false)
  const field = { type: show ? 'text' : 'password', disabled: readOnly }
  return (
    <Panel>
      <div style={{ padding: '16px 18px' }}>
        <CardTitle>CHANGE PASSWORD</CardTitle>
        <div style={{ fontFamily: exo, fontSize: 12, color: C.muted, marginBottom: 14 }}>
          Last changed here: {when(p.password_changed)}
        </div>
        <form
          onSubmit={e => e.preventDefault()}
          style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 420 }}
        >
          <input
            type="text"
            name="username"
            autoComplete="username"
            value={p.username || p.email || ''}
            readOnly
            hidden
          />

          <TextInput
            {...field}
            name="CURRENT PASSWORD"
            autoComplete="current-password"
            value={w.current}
            onText={w.setCurrent}
          />
          <div>
            <TextInput {...field} name="NEW PASSWORD" autoComplete="new-password" value={w.next} onText={w.setNext} />
            {w.next && <Strength password={w.next} />}
          </div>
          <TextInput
            {...field}
            name="CONFIRM NEW PASSWORD"
            autoComplete="new-password"
            value={w.again}
            onText={w.setAgain}
          />
          <div style={{ fontFamily: exo, fontSize: 12, color: C.muted }}>
            At least 8 characters, with letters and numbers. Do not use your username.
          </div>
          <Tick on={show} onTick={setShow}>
            Show passwords
          </Tick>
          <Tick on={w.others} onTick={w.setOthers}>
            Sign me out on my other devices
          </Tick>
          {w.message && (
            <div style={{ fontFamily: exo, fontSize: 13, color: w.message.ok ? C.green : C.red }}>{w.message.text}</div>
          )}
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Btn small color={C.green} disabled={w.busy || readOnly || !w.complete} onClick={w.change}>
              CHANGE PASSWORD
            </Btn>
          </div>
        </form>
      </div>
    </Panel>
  )
}
