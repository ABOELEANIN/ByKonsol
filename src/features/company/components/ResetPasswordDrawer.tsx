'use client'
import { useEffect, useState } from 'react'
import { Btn, C, Drawer, Field, PasswordInput, errMsg } from '@/shared/ui/kit'
import { tempPasswordProblem } from '@/shared/lib/password'

type Person = { id: string; full_name?: string | null; username?: string | null }

const WhatHappens = ({ person }: { person: Person | null }) => (
  <div style={{ fontSize: 14, color: C.sec, lineHeight: 1.5, marginBottom: 12 }}>
    Type a temporary password and give it to {person?.full_name} ({person?.username}). Their old password stops working
    now, and MyLogistics asks them to choose their own the next time they sign in.
  </div>
)

/** Drawer where an admin sets a temporary password for a person (People, Company people, Users & logins). */
export default function ResetPasswordDrawer({
  person,
  onClose,
  onDone,
  flash,
}: {
  person: Person | null
  onClose: () => void
  /** Called after the password was reset (the drawer then closes itself through onClose). */
  onDone?: (id: string) => void
  flash: (msg: string, ok?: boolean) => void
}) {
  const [rp, setRp] = useState({ a: '', b: '' })
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setRp({ a: '', b: '' })
  }, [person?.id])

  async function reset() {
    if (!person) return
    const weak = tempPasswordProblem(rp.a)
    if (weak) return flash(weak, false)
    if (rp.a !== rp.b) return flash('The two passwords do not match', false)
    setBusy(true)
    try {
      const res = await fetch('/api/admin/logins/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: person.id, password: rp.a }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error || 'Reset failed')
      flash(
        `Password reset. Give ${person.full_name} the temporary password; they must choose their own at next sign-in`,
      )
      onDone?.(person.id)
      onClose()
    } catch (e) {
      flash(errMsg(e), false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Drawer
      open={!!person}
      onClose={onClose}
      kicker="RESET PASSWORD"
      title={(person?.full_name || '').toUpperCase()}
      footer={
        <>
          <Btn variant="ghost" color={C.muted} onClick={onClose}>
            CANCEL
          </Btn>
          <Btn disabled={busy || rp.a.length < 8 || rp.a !== rp.b} onClick={reset}>
            {busy ? 'RESETTING…' : 'RESET PASSWORD'}
          </Btn>
        </>
      }
    >
      <WhatHappens person={person} />
      <Field label="TEMPORARY PASSWORD" required>
        <PasswordInput
          autoComplete="new-password"
          value={rp.a}
          onChange={e => setRp(r => ({ ...r, a: e.target.value }))}
          placeholder="At least 10 characters, letters and numbers"
        />
      </Field>
      <Field label="TYPE IT AGAIN" required>
        <PasswordInput
          autoComplete="new-password"
          value={rp.b}
          onChange={e => setRp(r => ({ ...r, b: e.target.value }))}
        />
      </Field>
      {rp.b && rp.a !== rp.b && (
        <div style={{ color: C.red, fontSize: 13, marginTop: 8 }}>The two passwords do not match.</div>
      )}
    </Drawer>
  )
}
