'use client'
import { useEffect, useState } from 'react'
import { Btn, C, Drawer, Field, Input, errMsg } from '@/shared/ui/kit'
import { tempPasswordProblem } from '@/shared/lib/password'

/** Drawer where an admin sets a temporary password for a person (People, Company people, Users & logins). */
export default function ResetPasswordDrawer({
  person,
  onClose,
  onDone,
  flash,
}: {
  person: { id: string; full_name?: string | null; username?: string | null } | null
  onClose: () => void
  /** Called after the password was reset (the drawer then closes itself through onClose). */
  onDone?: (id: string) => void
  flash: (msg: string, ok?: boolean) => void
}) {
  const [rp, setRp] = useState({ a: '', b: '', show: false })
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setRp({ a: '', b: '', show: false })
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
      <div style={{ fontSize: 14, color: C.sec, lineHeight: 1.5, marginBottom: 12 }}>
        Type a temporary password and give it to {person?.full_name} ({person?.username}). Their old password stops
        working now, and ByKonsol asks them to choose their own the next time they sign in.
      </div>
      <Field label="TEMPORARY PASSWORD" required>
        <Input
          type={rp.show ? 'text' : 'password'}
          autoComplete="new-password"
          value={rp.a}
          onChange={e => setRp(r => ({ ...r, a: e.target.value }))}
          placeholder="At least 10 characters, letters and numbers"
        />
      </Field>
      <Field label="TYPE IT AGAIN" required>
        <Input
          type={rp.show ? 'text' : 'password'}
          autoComplete="new-password"
          value={rp.b}
          onChange={e => setRp(r => ({ ...r, b: e.target.value }))}
        />
      </Field>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, color: C.sec, cursor: 'pointer' }}>
        <input type="checkbox" checked={rp.show} onChange={e => setRp(r => ({ ...r, show: e.target.checked }))} /> Show
        password
      </label>
      {rp.b && rp.a !== rp.b && (
        <div style={{ color: C.red, fontSize: 13, marginTop: 8 }}>The two passwords do not match.</div>
      )}
    </Drawer>
  )
}
