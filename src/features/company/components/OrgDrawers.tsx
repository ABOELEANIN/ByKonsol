'use client'
import type { OrgM } from './useOrganisation'
import { Btn, C, Drawer, Field, Input, Select, Td, Th, exo } from '@/shared/ui/kit'
import { NO_DEPT } from './OrganisationClientParts'
import PeopleDrawers from './PeopleDrawers'

type Part = { m: OrgM }

/** Making a department, or giving it another name */
function DepartmentDrawer({ m: { companyName, deptForm, setDeptForm, busy, saveDept } }: Part) {
  const name = deptForm?.name || ''
  return (
    <Drawer
      open={!!deptForm}
      onClose={() => setDeptForm(null)}
      kicker={companyName.toUpperCase()}
      title={deptForm?.id ? 'RENAME DEPARTMENT' : 'NEW DEPARTMENT'}
      footer={
        <>
          <Btn variant="ghost" color={C.muted} onClick={() => setDeptForm(null)}>
            CANCEL
          </Btn>
          <Btn disabled={busy || !name.trim()} onClick={saveDept}>
            SAVE
          </Btn>
        </>
      }
    >
      <Field label="NAME" required>
        <Input
          autoFocus
          value={name}
          maxLength={80}
          onChange={e => deptForm && setDeptForm({ ...deptForm, name: e.target.value })}
          onKeyDown={e => {
            if (e.key === 'Enter') saveDept()
          }}
        />
      </Field>
    </Drawer>
  )
}

type FnForm = NonNullable<OrgM['fnForm']>
type FieldsProps = { f: FnForm; set: OrgM['setFnForm']; deptOptions: OrgM['deptOptions'] }
const FunctionFields = ({ f, set, deptOptions }: FieldsProps) => (
  <>
    <Field label="NAME" required>
      <Input
        autoFocus
        value={f.name}
        maxLength={80}
        placeholder="e.g. Foreign Outbound"
        onChange={e => set({ ...f, name: e.target.value })}
      />
    </Field>
    <Field label="CODE">
      <Input
        value={f.module_code}
        maxLength={16}
        placeholder="e.g. FOU"
        onChange={e => set({ ...f, module_code: e.target.value.toUpperCase() })}
      />
    </Field>
    <Field label="DEPARTMENT">
      <Select
        value={f.department_id}
        onChange={v => set({ ...f, department_id: v || NO_DEPT })}
        options={deptOptions}
      />
    </Field>
    <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontFamily: exo, fontSize: 14, color: C.sec }}>
      <input type="checkbox" checked={f.is_active} onChange={e => set({ ...f, is_active: e.target.checked })} /> Active
    </label>
  </>
)
const FunctionDrawer = ({ m: { companyName, fnForm, setFnForm, busy, saveFn, deptOptions } }: Part) => (
  <Drawer
    open={!!fnForm}
    onClose={() => setFnForm(null)}
    kicker={companyName.toUpperCase()}
    title={fnForm?.id ? 'EDIT FUNCTION' : 'NEW FUNCTION'}
    footer={
      <>
        <Btn variant="ghost" color={C.muted} onClick={() => setFnForm(null)}>
          CANCEL
        </Btn>
        <Btn disabled={busy || !fnForm?.name.trim()} onClick={saveFn}>
          SAVE
        </Btn>
      </>
    }
  >
    {fnForm && <FunctionFields f={fnForm} set={setFnForm} deptOptions={deptOptions} />}
  </Drawer>
)

const DeleteFunction = ({ m: { confirm, setConfirm, busy, deleteFn } }: Part) => (
  <Drawer
    open={!!confirm}
    onClose={() => setConfirm(null)}
    kicker="DELETE FUNCTION"
    title={confirm ? `Delete ${confirm.name}?` : ''}
    footer={
      <>
        <Btn variant="ghost" color={C.muted} onClick={() => setConfirm(null)}>
          KEEP
        </Btn>
        <Btn color={C.red} disabled={busy} onClick={deleteFn}>
          DELETE
        </Btn>
      </>
    }
  >
    <div style={{ fontFamily: exo, fontSize: 14, color: C.sec, lineHeight: 1.5 }}>
      {confirm?.detail} This cannot be undone.
    </div>
  </Drawer>
)

type Department = NonNullable<OrgM['confirmDept']>
/** Why a department with active steps cannot be deleted, and which steps those are */
const Blocked = ({ d, m: { delCounts, isSuperAdmin, assigned } }: Part & { d: Department }) => (
  <>
    <div style={{ fontFamily: exo, fontSize: 14, color: C.amber, lineHeight: 1.6 }}>
      This department has {delCounts.active} active step assignment(s) and {delCounts.open} open step(s). Deleting it is
      blocked until they are cleared.
      {isSuperAdmin &&
        ' The Portal Super Admin can override: the assignments below are removed and members are taken out of this department (they keep their other departments).'}
    </div>
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead>
        <tr>
          <Th>STEP</Th>
          <Th>PROCESS</Th>
          <Th>PORTAL CUSTOMER</Th>
        </tr>
      </thead>
      <tbody>
        {(assigned[d.id] || []).map(s => (
          <tr key={s.id}>
            <Td>{s.step_name}</Td>
            <Td>{s.process_name}</Td>
            <Td>{s.customer}</Td>
          </tr>
        ))}
      </tbody>
    </table>
  </>
)
function WhatStays({ d, m: { fns } }: Part & { d: Department }) {
  const n = fns.filter(f => f.department_id === d.id).length
  return (
    <div style={{ fontFamily: exo, fontSize: 14, color: C.sec, lineHeight: 1.5 }}>
      {n ? `Its ${n} function(s) stay, under "Not in a department". ` : ''}
      Members are taken out of this department and keep their other departments. This cannot be undone.
    </div>
  )
}

/** Only the Portal Super Admin can delete a department that still has active steps */
function DeleteButton({
  d,
  blocked,
  m: { isSuperAdmin, busy, removeDept },
}: Part & { d: Department; blocked: boolean }) {
  if (blocked && !isSuperAdmin) return null
  return (
    <Btn color={C.red} disabled={busy} onClick={() => removeDept(d, blocked)}>
      {blocked ? 'OVERRIDE AND DELETE' : 'DELETE'}
    </Btn>
  )
}
function DeleteDepartment({ m }: Part) {
  const d = m.confirmDept
  const blocked = m.delCounts.active > 0
  const Why = blocked ? Blocked : WhatStays
  const close = () => m.setConfirmDept(null)
  return (
    <Drawer
      open={!!d}
      onClose={close}
      kicker="DELETE DEPARTMENT"
      title={d?.name.toUpperCase() || ''}
      footer={
        <>
          <Btn variant="ghost" color={C.muted} onClick={close}>
            KEEP
          </Btn>
          {d && <DeleteButton d={d} blocked={blocked} m={m} />}
        </>
      }
    >
      {d && <Why d={d} m={m} />}
    </Drawer>
  )
}

export default function OrgDrawers({ m }: Part) {
  return (
    <>
      <PeopleDrawers a={m.pa} />
      <DepartmentDrawer m={m} />
      <FunctionDrawer m={m} />
      <DeleteFunction m={m} />
      <DeleteDepartment m={m} />
    </>
  )
}
