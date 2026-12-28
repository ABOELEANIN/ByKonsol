'use client'
// The windows for one person: create a login, add, edit, remove, and set a temporary password.
import { Btn, C, Drawer, Field, Input, PasswordInput, Select, mono } from '@/shared/ui/kit'
import { canManage, editableRoles, isPlatformRole, signsInAs } from '../lib/people'
import { ChipPick, IdFields } from './PeopleParts'
import ResetPasswordDrawer from './ResetPasswordDrawer'
import type { PeopleAdmin } from './usePeopleAdmin'

type Props = { a: PeopleAdmin }

export default function PeopleDrawers({ a }: Props) {
  return (
    <>
      <LoginDrawer a={a} />
      <ResetPasswordDrawer person={a.resetting} onClose={() => a.setResetting(null)} flash={a.flash} />
      <EditDrawer a={a} />
      <RemoveDrawer a={a} />
      <AddDrawer a={a} />
    </>
  )
}

/** The departments and functions of the person in the form. */
function Places({ a }: Props) {
  return (
    <>
      <Field label="DEPARTMENTS">
        <ChipPick
          items={a.depts}
          value={a.formDepts}
          onChange={a.setFormDepts}
          empty="THIS ORGANIZATION HAS NO DEPARTMENTS YET"
        />
      </Field>
      <Field label="FUNCTION">
        <ChipPick items={a.fns} value={a.formFns} onChange={a.setFormFns} empty="NO FUNCTIONS YET" />
      </Field>
    </>
  )
}

/** Create login for an invited person */
function LoginDrawer({ a }: Props) {
  const { loginFor, setLoginFor, form, set, busy, createInvitedLogin } = a
  return (
    <Drawer
      open={!!loginFor}
      onClose={() => setLoginFor(null)}
      kicker="CREATE LOGIN"
      title={loginFor?.full_name || ''}
      footer={
        <>
          <Btn variant="ghost" color={C.muted} onClick={() => setLoginFor(null)}>
            CANCEL
          </Btn>
          <Btn disabled={busy || !form.username || !form.password} onClick={createInvitedLogin}>
            {busy ? 'CREATING…' : 'CREATE LOGIN'}
          </Btn>
        </>
      }
    >
      <Field label="USERNAME (E-MAIL ADDRESS)" required>
        <Input
          value={form.username || ''}
          onChange={e => set('username', e.target.value)}
          placeholder="name@company.com"
        />
      </Field>
      <Field label="TEMPORARY PASSWORD" required>
        <PasswordInput
          autoComplete="new-password"
          value={form.password || ''}
          onChange={e => set('password', e.target.value)}
        />
      </Field>
      <div style={{ fontFamily: mono, fontSize: 12, color: C.muted, lineHeight: 1.6 }}>
        THEY SIGN IN WITH THE USERNAME AND THIS PASSWORD, THEN MUST CHOOSE THEIR OWN PASSWORD (8+ CHARACTERS) BEFORE
        CONTINUING.
      </div>
    </Drawer>
  )
}

type Person = NonNullable<PeopleAdmin['editing']>
type PersonProps = Props & { editing: Person }
function Role({ a: { viewer, form, set, roleLabel }, editing }: PersonProps) {
  if (editing.portal_role === 'logistics_manager')
    return (
      <div style={{ fontFamily: mono, fontSize: 12, color: C.muted, lineHeight: 1.6 }}>
        ROLE: LOGISTICS MANAGER. TO REPLACE THEM, USE MAKE LM ON ANOTHER PERSON OF THIS ORGANIZATION.
      </div>
    )
  return (
    <Field label="ROLE">
      <Select
        value={form.portal_role || ''}
        onChange={v => set('portal_role', v)}
        options={editableRoles(viewer, editing).map(r => ({ value: r, label: roleLabel(r) }))}
      />
    </Field>
  )
}
/** The name to sign in with and the role: only a portal admin changes them, and never those of a protected person */
function SignIn({ a, editing }: PersonProps) {
  const { viewer, form, set } = a
  if (!isPlatformRole(viewer.role) || editing.is_protected)
    return (
      <div style={{ fontFamily: mono, fontSize: 12, color: C.muted, lineHeight: 1.6 }}>
        USERNAME {signsInAs(editing) ? `(${signsInAs(editing)}) ` : ''}AND ROLE STAY AS THEY ARE. ASK A PORTAL ADMIN TO
        CHANGE THEM.
      </div>
    )
  return (
    <>
      <Field label="USERNAME (E-MAIL ADDRESS)">
        <Input
          value={form.username || ''}
          onChange={e => set('username', e.target.value)}
          placeholder="name@company.com"
        />
      </Field>
      <Role a={a} editing={editing} />
      <div style={{ fontFamily: mono, fontSize: 12, color: C.muted, lineHeight: 1.6 }}>
        A NEW USERNAME TAKES EFFECT AT THEIR NEXT SIGN-IN. THEIR PASSWORD STAYS THE SAME.
      </div>
    </>
  )
}
function Manager({ a: { viewer, form, set, managerOptions }, editing }: PersonProps) {
  if (!isPlatformRole(viewer.role) && !canManage(viewer, editing)) return null
  return (
    <Field label="MANAGER">
      <Select
        value={form.manager_id || ''}
        onChange={v => set('manager_id', v)}
        placeholder="Top Management"
        options={managerOptions(editing.id)}
      />
    </Field>
  )
}

function EditDrawer({ a }: Props) {
  const { editing, setEditing, form, set, busy, saveEdit } = a
  return (
    <Drawer
      open={!!editing}
      onClose={() => setEditing(null)}
      kicker="EDIT PERSON"
      title={editing?.full_name || ''}
      footer={
        <>
          <Btn variant="ghost" color={C.muted} onClick={() => setEditing(null)}>
            CANCEL
          </Btn>
          <Btn disabled={busy || !form.full_name} onClick={saveEdit}>
            {busy ? 'SAVING…' : 'SAVE'}
          </Btn>
        </>
      }
    >
      <Field label="FULL NAME" required>
        <Input value={form.full_name || ''} onChange={e => set('full_name', e.target.value)} />
      </Field>
      <IdFields v={form} set={set} />
      <Field label="PHONE">
        <Input value={form.phone || ''} onChange={e => set('phone', e.target.value)} />
      </Field>
      <Places a={a} />
      {editing && (
        <>
          <Manager a={a} editing={editing} />
          <SignIn a={a} editing={editing} />
        </>
      )}
    </Drawer>
  )
}

function RemoveDrawer({ a }: Props) {
  const { removing, setRemoving, busy, confirmRemove } = a
  return (
    <Drawer
      open={!!removing}
      onClose={() => setRemoving(null)}
      kicker="REMOVE PERSON"
      title={removing?.full_name || ''}
      footer={
        <>
          <Btn variant="ghost" color={C.muted} onClick={() => setRemoving(null)}>
            KEEP
          </Btn>
          <Btn color={C.red} disabled={busy} onClick={confirmRemove}>
            {busy ? 'REMOVING…' : 'REMOVE'}
          </Btn>
        </>
      }
    >
      <div style={{ fontSize: 14, color: C.sec, lineHeight: 1.7 }}>
        {removing?.full_name} will no longer be able to sign in and will disappear from the organisation. Steps assigned
        to them personally are cleared; steps assigned to their departments stay with those departments.
        <div style={{ marginTop: 10 }}>
          Their past work stays in the shipment history. A Portal Admin can restore them if needed.
        </div>
      </div>
    </Drawer>
  )
}

/** A new Logistics Manager takes the place of the one before */
function Replaces({ a: { form, people } }: Props) {
  const taken = people.some(p => p.portal_role === 'logistics_manager' && p.is_active)
  if (form.portal_role !== 'logistics_manager' || !taken) return null
  return (
    <div style={{ fontFamily: mono, fontSize: 12, color: C.amber, lineHeight: 1.6 }}>
      THIS ORGANIZATION ALREADY HAS A LOGISTICS MANAGER. THE NEW ONE REPLACES THEM AND TAKES OVER ALL PROCESSES,
      DEPARTMENTS AND EXTERNAL ORGANIZATION LINKS.
    </div>
  )
}

/** What a new login cannot do without */
const NEEDED = ['full_name', 'username', 'password', 'portal_role'] as const

/** Add a new person with a login */
function AddDrawer({ a }: Props) {
  const { adding, setAdding, form, set, busy, addPerson, grantable, managerOptions, roleLabel } = a
  return (
    <Drawer
      open={adding}
      onClose={() => setAdding(false)}
      kicker="ADD PERSON"
      title="NEW USER"
      footer={
        <>
          <Btn variant="ghost" color={C.muted} onClick={() => setAdding(false)}>
            CANCEL
          </Btn>
          <Btn disabled={busy || NEEDED.some(k => !form[k])} onClick={addPerson}>
            {busy ? 'CREATING…' : 'CREATE'}
          </Btn>
        </>
      }
    >
      <Field label="FULL NAME" required>
        <Input value={form.full_name || ''} onChange={e => set('full_name', e.target.value)} />
      </Field>
      <IdFields v={{ id_type: 'NID', id_country: 'EG', ...form }} set={set} />
      <Field label="ROLE" required>
        <Select
          value={form.portal_role || ''}
          onChange={v => set('portal_role', v)}
          options={grantable.map(r => ({ value: r, label: roleLabel(r) }))}
        />
      </Field>
      <Places a={a} />
      <Field label="MANAGER">
        <Select
          value={form.manager_id || ''}
          onChange={v => set('manager_id', v)}
          placeholder="Top Management"
          options={managerOptions()}
        />
      </Field>
      <Field label="USERNAME (E-MAIL ADDRESS)" required>
        <Input
          value={form.username || ''}
          onChange={e => set('username', e.target.value)}
          placeholder="name@company.com"
        />
      </Field>
      <Field label="TEMPORARY PASSWORD" required>
        <PasswordInput
          autoComplete="new-password"
          value={form.password || ''}
          onChange={e => set('password', e.target.value)}
        />
      </Field>
      <Replaces a={a} />
    </Drawer>
  )
}
