'use client'
import type { PeopleM } from './useCompanyPeople'
import { Btn, C, Drawer, Field, Input, Select, mono } from '@/shared/ui/kit'
import { IdFields } from './PeopleAdmin'
import ResetPasswordDrawer from './ResetPasswordDrawer'
import { ChipPick, DeptToggle } from './CompanyPeopleParts'

export default function PeopleDrawers({ m }: { m: PeopleM }) {
  const {
    companyId,
    flash,
    people,
    depts,
    loginFor,
    setLoginFor,
    adding,
    setAdding,
    form,
    setForm,
    busy,
    editing,
    setEditing,
    ef,
    setEf,
    efDepts,
    setEfDepts,
    formDepts,
    setFormDepts,
    fns,
    efFns,
    setEfFns,
    formFns,
    setFormFns,
    removing,
    setRemoving,
    resetting,
    setResetting,
    roleLabel,
    isPlatform,
    grantable,
    createLogin,
    saveEdit,
    confirmRemove,
    canManagePerson,
    editRoles,
    managerOptions,
  } = m
  return (
    <>
      {/* Create login for a pending person */}
      <Drawer
        open={!!loginFor}
        onClose={() => setLoginFor(null)}
        kicker="CREATE LOGIN"
        title={loginFor?.full_name.toUpperCase() || ''}
        footer={
          <>
            <Btn variant="ghost" color={C.muted} onClick={() => setLoginFor(null)}>
              CANCEL
            </Btn>
            <Btn
              disabled={busy || !form.username || !form.password}
              onClick={() => createLogin({ invite_id: loginFor!.id, username: form.username, password: form.password })}
            >
              {busy ? 'CREATING…' : 'CREATE LOGIN'}
            </Btn>
          </>
        }
      >
        <Field label="USERNAME" required>
          <Input
            value={form.username || ''}
            onChange={e => setForm(f => ({ ...f, username: e.target.value }))}
            placeholder="Karim.Ahmed"
          />
        </Field>
        <Field label="TEMPORARY PASSWORD" required>
          <Input
            type="password"
            autoComplete="new-password"
            value={form.password || ''}
            onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
          />
        </Field>
        <div style={{ fontFamily: mono, fontSize: 12, color: C.muted, lineHeight: 1.6 }}>
          THEY SIGN IN WITH THE USERNAME AND THIS PASSWORD, THEN MUST CHOOSE THEIR OWN PASSWORD (8+ CHARACTERS) BEFORE
          CONTINUING.
        </div>
      </Drawer>

      {/* Reset a password */}
      <ResetPasswordDrawer person={resetting} onClose={() => setResetting(null)} flash={flash} />

      {/* Edit a person */}
      <Drawer
        open={!!editing}
        onClose={() => setEditing(null)}
        kicker="EDIT PERSON"
        title={(editing?.full_name || '').toUpperCase()}
        footer={
          <>
            <Btn variant="ghost" color={C.muted} onClick={() => setEditing(null)}>
              CANCEL
            </Btn>
            <Btn disabled={busy || !ef.full_name} onClick={saveEdit}>
              {busy ? 'SAVING…' : 'SAVE'}
            </Btn>
          </>
        }
      >
        <Field label="FULL NAME" required>
          <Input value={ef.full_name || ''} onChange={e => setEf(f => ({ ...f, full_name: e.target.value }))} />
        </Field>
        <IdFields v={ef} set={(k, val) => setEf(f => ({ ...f, [k]: val }))} />
        <Field label="PHONE">
          <Input value={ef.phone || ''} onChange={e => setEf(f => ({ ...f, phone: e.target.value }))} />
        </Field>
        <Field label="DEPARTMENTS">
          <DeptToggle depts={depts} value={efDepts} onChange={setEfDepts} />
        </Field>
        <Field label="FUNCTION">
          <ChipPick
            items={fns}
            value={efFns}
            onChange={setEfFns}
            empty="NO FUNCTIONS YET. ADD THEM IN THE FUNCTIONS CARD."
          />
        </Field>
        {editing && (isPlatform || canManagePerson(editing)) && (
          <Field label="MANAGER">
            <Select
              value={ef.manager_id || ''}
              onChange={v => setEf(f => ({ ...f, manager_id: v }))}
              placeholder="Top Management"
              options={managerOptions(editing.id)}
            />
          </Field>
        )}
        {isPlatform && editing && !editing.is_protected ? (
          <>
            <Field label="USERNAME">
              <Input
                value={ef.username || ''}
                onChange={e => setEf(f => ({ ...f, username: e.target.value }))}
                placeholder="First.Last"
              />
            </Field>
            {editing.portal_role === 'logistics_manager' ? (
              <div style={{ fontFamily: mono, fontSize: 12, color: C.muted, lineHeight: 1.6 }}>
                ROLE: LOGISTICS MANAGER. TO REPLACE THEM, USE MAKE LM ON ANOTHER PERSON OF THIS ORGANIZATION.
              </div>
            ) : (
              <Field label="ROLE">
                <Select
                  value={ef.portal_role || ''}
                  onChange={v => setEf(f => ({ ...f, portal_role: v }))}
                  options={editRoles(editing).map(r => ({ value: r, label: roleLabel(r) }))}
                />
              </Field>
            )}
            <div style={{ fontFamily: mono, fontSize: 12, color: C.muted, lineHeight: 1.6 }}>
              A NEW USERNAME TAKES EFFECT AT THEIR NEXT SIGN-IN. THEIR PASSWORD STAYS THE SAME.
            </div>
          </>
        ) : (
          <div style={{ fontFamily: mono, fontSize: 12, color: C.muted, lineHeight: 1.6 }}>
            USERNAME {editing?.username ? `(${editing.username}) ` : ''}AND ROLE STAY AS THEY ARE. ASK A PORTAL ADMIN TO
            CHANGE THEM.
          </div>
        )}
      </Drawer>

      {/* Remove a person */}
      <Drawer
        open={!!removing}
        onClose={() => setRemoving(null)}
        kicker="REMOVE PERSON"
        title={(removing?.full_name || '').toUpperCase()}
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
          {removing?.full_name} will no longer be able to sign in and will disappear from your people list. Steps
          assigned to them personally are cleared; steps assigned to their departments stay with those departments.
          <div style={{ marginTop: 10 }}>
            Their past work stays in the shipment history. A Portal Admin can restore them if needed.
          </div>
        </div>
      </Drawer>

      {/* Add a new person with a login */}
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
            <Btn
              disabled={busy || !form.full_name || !form.username || !form.password || !form.portal_role}
              onClick={() =>
                createLogin({
                  company_id: companyId,
                  full_name: form.full_name,
                  id_type: form.id_type || 'NID',
                  id_country: form.id_country || 'EG',
                  id_number: form.id_number,
                  portal_role: form.portal_role,
                  department_ids: Object.keys(formDepts),
                  function_ids: formFns,
                  manager_id: form.manager_id || null,
                  username: form.username,
                  password: form.password,
                })
              }
            >
              {busy ? 'CREATING…' : 'CREATE'}
            </Btn>
          </>
        }
      >
        <Field label="FULL NAME" required>
          <Input value={form.full_name || ''} onChange={e => setForm(f => ({ ...f, full_name: e.target.value }))} />
        </Field>
        <IdFields
          v={{ id_type: 'NID', id_country: 'EG', ...form }}
          set={(k, val) => setForm(f => ({ ...f, [k]: val }))}
        />
        <Field label="ROLE" required>
          <Select
            value={form.portal_role || ''}
            onChange={v => setForm(f => ({ ...f, portal_role: v }))}
            options={grantable.map(r => ({ value: r, label: roleLabel(r) }))}
          />
        </Field>
        <Field label="DEPARTMENTS">
          <DeptToggle depts={depts} value={formDepts} onChange={setFormDepts} />
        </Field>
        <Field label="FUNCTION">
          <ChipPick
            items={fns}
            value={formFns}
            onChange={setFormFns}
            empty="NO FUNCTIONS YET. ADD THEM IN THE FUNCTIONS CARD."
          />
        </Field>
        <Field label="MANAGER">
          <Select
            value={form.manager_id || ''}
            onChange={v => setForm(f => ({ ...f, manager_id: v }))}
            placeholder="Top Management"
            options={managerOptions()}
          />
        </Field>
        <Field label="USERNAME" required>
          <Input
            value={form.username || ''}
            onChange={e => setForm(f => ({ ...f, username: e.target.value }))}
            placeholder="First.Last"
          />
        </Field>
        <Field label="TEMPORARY PASSWORD" required>
          <Input
            type="password"
            autoComplete="new-password"
            value={form.password || ''}
            onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
          />
        </Field>
        {form.portal_role === 'logistics_manager' &&
          people.some(p => p.portal_role === 'logistics_manager' && p.is_active) && (
            <div style={{ fontFamily: mono, fontSize: 12, color: C.amber, lineHeight: 1.6 }}>
              THIS ORGANIZATION ALREADY HAS A LOGISTICS MANAGER. THE NEW ONE REPLACES THEM AND TAKES OVER ALL PROCESSES,
              DEPARTMENTS AND EXTERNAL ORGANIZATION LINKS.
            </div>
          )}
      </Drawer>
    </>
  )
}
