'use client'
import type { OrgM } from './useOrganisation'
import { Btn, C, Drawer, Field, Input, Select, Td, Th, exo } from '@/shared/ui/kit'
import { NO_DEPT } from './OrganisationClientParts'
import PeopleDrawers from './PeopleDrawers'

export default function OrgDrawers({ m }: { m: OrgM }) {
  const {
    isSuperAdmin,
    fns,
    assigned,
    deptForm,
    setDeptForm,
    fnForm,
    setFnForm,
    confirm,
    setConfirm,
    confirmDept,
    setConfirmDept,
    busy,
    companyName,
    pa,
    saveDept,
    removeDept,
    saveFn,
    deleteFn,
    deptOptions,
    delCounts,
  } = m
  return (
    <>
      <PeopleDrawers a={pa} />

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
            <Btn disabled={busy || !deptForm?.name.trim()} onClick={saveDept}>
              SAVE
            </Btn>
          </>
        }
      >
        <Field label="NAME" required>
          <Input
            autoFocus
            value={deptForm?.name || ''}
            maxLength={80}
            onChange={e => deptForm && setDeptForm({ ...deptForm, name: e.target.value })}
            onKeyDown={e => {
              if (e.key === 'Enter') saveDept()
            }}
          />
        </Field>
      </Drawer>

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
        {fnForm && (
          <>
            <Field label="NAME" required>
              <Input
                autoFocus
                value={fnForm.name}
                maxLength={80}
                placeholder="e.g. Foreign Outbound"
                onChange={e => setFnForm({ ...fnForm, name: e.target.value })}
              />
            </Field>
            <Field label="CODE">
              <Input
                value={fnForm.module_code}
                maxLength={16}
                placeholder="e.g. FOU"
                onChange={e => setFnForm({ ...fnForm, module_code: e.target.value.toUpperCase() })}
              />
            </Field>
            <Field label="DEPARTMENT">
              <Select
                value={fnForm.department_id}
                onChange={v => setFnForm({ ...fnForm, department_id: v || NO_DEPT })}
                options={deptOptions}
              />
            </Field>
            <label
              style={{ display: 'flex', gap: 8, alignItems: 'center', fontFamily: exo, fontSize: 14, color: C.sec }}
            >
              <input
                type="checkbox"
                checked={fnForm.is_active}
                onChange={e => setFnForm({ ...fnForm, is_active: e.target.checked })}
              />{' '}
              Active
            </label>
          </>
        )}
      </Drawer>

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

      <Drawer
        open={!!confirmDept}
        onClose={() => setConfirmDept(null)}
        kicker="DELETE DEPARTMENT"
        title={confirmDept?.name.toUpperCase() || ''}
        footer={
          <>
            <Btn variant="ghost" color={C.muted} onClick={() => setConfirmDept(null)}>
              KEEP
            </Btn>
            {confirmDept &&
              (delCounts.active > 0 ? (
                isSuperAdmin && (
                  <Btn color={C.red} disabled={busy} onClick={() => removeDept(confirmDept, true)}>
                    OVERRIDE AND DELETE
                  </Btn>
                )
              ) : (
                <Btn color={C.red} disabled={busy} onClick={() => removeDept(confirmDept, false)}>
                  DELETE
                </Btn>
              ))}
          </>
        }
      >
        {confirmDept &&
          (delCounts.active > 0 ? (
            <>
              <div style={{ fontFamily: exo, fontSize: 14, color: C.amber, lineHeight: 1.6 }}>
                This department has {delCounts.active} active step assignment(s) and {delCounts.open} open step(s).
                Deleting it is blocked until they are cleared.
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
                  {(assigned[confirmDept.id] || []).map(s => (
                    <tr key={s.id}>
                      <Td>{s.step_name}</Td>
                      <Td>{s.process_name}</Td>
                      <Td>{s.customer}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <div style={{ fontFamily: exo, fontSize: 14, color: C.sec, lineHeight: 1.5 }}>
              {(() => {
                const n = fns.filter(f => f.department_id === confirmDept.id).length
                return n ? `Its ${n} function(s) stay, under "Not in a department". ` : ''
              })()}
              Members are taken out of this department and keep their other departments. This cannot be undone.
            </div>
          ))}
      </Drawer>
    </>
  )
}
