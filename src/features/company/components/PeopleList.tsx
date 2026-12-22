'use client'
import type { PeopleM } from './useCompanyPeople'
import CompanyFunctions from './CompanyFunctions'
import { Badge, Btn, C, Empty, Panel, Select, Td, Th, mono } from '@/shared/ui/kit'
import { DeptChips } from './CompanyPeopleParts'

export default function PeopleList({ m }: { m: PeopleM }) {
  const {
    companyId,
    companyType,
    viewerRole,
    ownCompany,
    people,
    depts,
    loading,
    setAdding,
    setForm,
    setEditing,
    setEf,
    setEfDepts,
    setFormDepts,
    userDepts,
    fns,
    setEfFns,
    setFormFns,
    setRemoving,
    showRemoved,
    setShowRemoved,
    setResetting,
    roleLabel,
    roleColor,
    isPlatform,
    deptLabel,
    load,
    grantable,
    addDepartment,
    removeDepartment,
    setFunctions,
    setManager,
    makeDirector,
    makeManager,
    canResetPassword,
    toggleActive,
    canManagePerson,
    canEditPerson,
    managerOptions,
    personName,
    removedCount,
    listed,
    SortTh,
  } = m
  return (
    <>
      <Panel
        title={`PEOPLE · ${people.length - removedCount}`}
        right={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {removedCount > 0 && (
              <Btn small variant="ghost" color={C.muted} onClick={() => setShowRemoved(v => !v)}>
                {showRemoved ? 'HIDE' : 'SHOW'} REMOVED ({removedCount})
              </Btn>
            )}
            {grantable.length > 0 && (
              <Btn
                small
                onClick={() => {
                  setForm({ portal_role: grantable[0] })
                  setFormDepts({})
                  setFormFns([])
                  setAdding(true)
                }}
              >
                + ADD PERSON
              </Btn>
            )}
          </div>
        }
      >
        {loading ? (
          <Empty>LOADING…</Empty>
        ) : listed.length === 0 ? (
          <Empty>NO ACTIVE USERS YET</Empty>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <SortTh k="name" label="NAME" />
                <SortTh k="username" label="USERNAME" />
                <SortTh k="role" label="ROLE" />
                <SortTh k="departments" label="DEPARTMENTS" />
                <SortTh k="functions" label="FUNCTION" />
                <SortTh k="manager" label="MANAGER" />
                <SortTh k="status" label="STATUS" />
                <Th />
              </tr>
            </thead>
            <tbody>
              {listed.map(p => (
                <tr key={p.id}>
                  <Td style={{ color: C.text, fontWeight: 600 }}>
                    {p.full_name}
                    {p.is_protected && (
                      <span style={{ marginLeft: 6, color: C.purple, fontSize: 12 }} title="Protected account">
                        ◆
                      </span>
                    )}
                  </Td>
                  <Td style={{ fontFamily: mono, fontSize: 13 }}>{p.username || p.email}</Td>
                  <Td>
                    {p.portal_role ? <Badge color={roleColor(p.portal_role)}>{roleLabel(p.portal_role)}</Badge> : '—'}
                  </Td>
                  <Td>
                    <DeptChips
                      depts={depts}
                      label={id => deptLabel(p.id, id)}
                      value={userDepts[p.id] || []}
                      editable={!p.removed_at && (canManagePerson(p) || (isPlatform && !p.is_protected))}
                      onAdd={id => addDepartment(p.id, id)}
                      onRemove={id => removeDepartment(p.id, id)}
                    />
                  </Td>
                  <Td>
                    <DeptChips
                      depts={fns}
                      label={id => fns.find(f => f.id === id)?.name || '?'}
                      value={(p.function_ids || []).filter(id => fns.some(f => f.id === id))}
                      editable={!p.removed_at && (canManagePerson(p) || (isPlatform && !p.is_protected))}
                      onAdd={id => setFunctions(p, [...(p.function_ids || []), id])}
                      onRemove={id =>
                        setFunctions(
                          p,
                          (p.function_ids || []).filter(x => x !== id),
                        )
                      }
                    />
                  </Td>
                  <Td>
                    {!p.removed_at && (canManagePerson(p) || (isPlatform && !p.is_protected)) ? (
                      <Select
                        value={p.manager_id || ''}
                        onChange={v => setManager(p.id, v)}
                        placeholder="Top Management"
                        options={managerOptions(p.id)}
                        style={{ padding: '4px 8px', fontSize: 13, minWidth: 140 }}
                      />
                    ) : (
                      personName(p.manager_id)
                    )}
                  </Td>
                  <Td>
                    <Badge color={p.removed_at ? C.red : p.is_active ? C.green : C.faint}>
                      {p.removed_at ? 'REMOVED' : p.is_active ? 'ACTIVE' : 'INACTIVE'}
                    </Badge>
                  </Td>
                  <Td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                      {viewerRole === 'super_admin' &&
                        companyType === 'client' &&
                        p.portal_role !== 'logistics_director' &&
                        p.portal_role !== 'portal_admin' &&
                        !p.is_protected &&
                        p.is_active &&
                        !p.removed_at && (
                          <Btn
                            small
                            variant="ghost"
                            color="#EAB308"
                            onClick={() => makeDirector(p.id)}
                            title="Make this person a Logistics Director"
                          >
                            MAKE LD
                          </Btn>
                        )}
                      {isPlatform &&
                        companyType === 'client' &&
                        p.portal_role !== 'logistics_manager' &&
                        p.portal_role !== 'logistics_director' &&
                        !p.is_protected &&
                        p.is_active && (
                          <Btn
                            small
                            variant="ghost"
                            color={C.green}
                            onClick={() => makeManager(p.id)}
                            title="Replaces the current logistics manager and transfers everything they own"
                          >
                            MAKE LM
                          </Btn>
                        )}
                      {canEditPerson(p) && !p.removed_at && (
                        <Btn
                          small
                          variant="ghost"
                          color={C.sec}
                          onClick={() => {
                            setEf({
                              full_name: p.full_name,
                              id_type: p.passport_number && !p.national_id ? 'PASSPORT' : 'NID',
                              id_country: p.nationality || 'EG',
                              id_number: p.national_id || p.passport_number || '',
                              phone: p.phone || '',
                              username: p.username || '',
                              portal_role: p.portal_role || '',
                              manager_id: p.manager_id || '',
                            })
                            setEfDepts(Object.fromEntries((userDepts[p.id] || []).map(id => [id, []])))
                            setEfFns(p.function_ids || [])
                            setEditing(p)
                          }}
                        >
                          EDIT
                        </Btn>
                      )}
                      {canResetPassword(p) && (
                        <Btn
                          small
                          variant="ghost"
                          color={C.blue}
                          onClick={() => {
                            setResetting(p)
                          }}
                          title="Set a temporary password; they choose their own at next sign-in"
                        >
                          RESET PASSWORD
                        </Btn>
                      )}
                      {canManagePerson(p) && !p.removed_at && (
                        <Btn
                          small
                          variant="ghost"
                          color={p.is_active ? C.amber : C.green}
                          onClick={() => toggleActive(p)}
                        >
                          {p.is_active ? 'DEACTIVATE' : 'REACTIVATE'}
                        </Btn>
                      )}
                      {canManagePerson(p) && !p.removed_at && (
                        <Btn small variant="ghost" color={C.red} onClick={() => setRemoving(p)}>
                          REMOVE
                        </Btn>
                      )}
                      {isPlatform && p.removed_at && (
                        <Btn small variant="ghost" color={C.green} onClick={() => toggleActive(p)}>
                          RESTORE
                        </Btn>
                      )}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      <CompanyFunctions
        companyId={companyId}
        people={people.filter(p => !p.removed_at).map(p => ({ id: p.id, function_ids: p.function_ids || [] }))}
        canManage={
          isPlatform || (ownCompany && (viewerRole === 'logistics_manager' || viewerRole === 'stakeholder_admin'))
        }
        onChanged={load}
      />
    </>
  )
}
