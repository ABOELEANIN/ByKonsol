'use client'
import type { OrgM } from './useOrganisation'
import { Badge, Btn, C, Empty, Panel, Td, Th, exo, mono } from '@/shared/ui/kit'
import { OrgFunction } from './OrgFunction'
import { OrgPerson } from './OrgPerson'
import { NO_FN, LOCK_TIP, meta, plural, Toggle } from './OrganisationClientParts'

export default function OrgTree({ m }: { m: OrgM }) {
  const {
    isSuperAdmin,
    depts,
    counts,
    assigned,
    loading,
    setDeptForm,
    setFnForm,
    setConfirmDept,
    showRemoved,
    companyName,
    pa,
    live,
    removed,
    deptsOf,
    isOpen,
    flip,
    toggleDept,
    move,
    unplaced,
    groups,
  } = m
  return (
    <>
      {loading && depts.length === 0 ? (
        <Panel>
          <Empty>LOADING…</Empty>
        </Panel>
      ) : groups.length === 0 ? (
        <Panel>
          <Empty>NO DEPARTMENTS YET · ADD ONE OR USE RESTORE DEFAULTS</Empty>
        </Panel>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {groups.map((g, gi) => {
            const o = isOpen(g.key)
            const d = g.dept
            const mem = d ? live.filter(p => deptsOf(p).includes(d.id)) : unplaced
            const noFn = d ? mem.filter(p => !g.items.some(f => (p.function_ids || []).includes(f.id))) : unplaced
            const cnt = d ? counts[d.id] || { active: 0, open: 0 } : { active: 0, open: 0 }
            const locked = !!d?.is_mandatory
            const blocked = cnt.active > 0
            const nfKey = `${g.key}/${NO_FN}`
            return (
              <Panel key={g.key} id={d?.id}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '12px 14px',
                    borderBottom: o ? `1px solid ${C.border}` : 'none',
                    flexWrap: 'wrap',
                  }}
                >
                  <Toggle open={o} onClick={() => flip(g.key)} label={d ? d.name : 'Not in a department'} />
                  <span
                    style={{
                      fontFamily: exo,
                      fontWeight: 700,
                      fontSize: 15,
                      color: d && !d.is_active ? C.faint : C.text,
                    }}
                  >
                    {d ? d.name : 'Not in a department'}
                  </span>
                  {locked ? (
                    <span title={LOCK_TIP}>
                      <Badge color={C.blue}>🔒 MANDATORY</Badge>
                    </span>
                  ) : (
                    d?.is_default && <Badge color={C.orange}>DEFAULT</Badge>
                  )}
                  {d && !d.is_active && <Badge color={C.muted}>SWITCHED OFF</Badge>}
                  <span style={meta}>
                    {plural(g.items.length, 'FUNCTION')} · {plural(mem.length, 'MEMBER')}
                    {d && (
                      <>
                        {' '}
                        ·{' '}
                        <span style={{ color: blocked ? C.blue : C.faint }}>
                          {plural(cnt.active, 'ASSIGNED STEP')}
                        </span>{' '}
                        · {cnt.open} OPEN
                      </>
                    )}
                  </span>
                  <span style={{ flex: 1 }} />
                  {d && o && (
                    <>
                      <Btn
                        small
                        variant="ghost"
                        color={C.sec}
                        disabled={gi === 0}
                        onClick={() => move('department', depts, gi, -1)}
                        title="Move up"
                      >
                        ↑
                      </Btn>
                      <Btn
                        small
                        variant="ghost"
                        color={C.sec}
                        disabled={gi >= depts.length - 1}
                        onClick={() => move('department', depts, gi, 1)}
                        title="Move down"
                      >
                        ↓
                      </Btn>
                      <Btn
                        small
                        variant="ghost"
                        color={C.blue}
                        onClick={() =>
                          setFnForm({ id: null, name: '', department_id: d.id, module_code: '', is_active: true })
                        }
                      >
                        + FUNCTION
                      </Btn>
                      {locked ? (
                        <span title={LOCK_TIP} style={{ ...meta, color: C.faint }}>
                          🔒 Cannot be renamed, switched off or deleted
                        </span>
                      ) : (
                        <>
                          <Btn
                            small
                            variant="ghost"
                            color={C.sec}
                            onClick={() => setDeptForm({ id: d.id, name: d.name })}
                          >
                            RENAME
                          </Btn>
                          <Btn
                            small
                            variant="ghost"
                            color={d.is_active ? C.amber : C.green}
                            onClick={() => toggleDept(d)}
                          >
                            {d.is_active ? 'SWITCH OFF' : 'SWITCH ON'}
                          </Btn>
                          <Btn
                            small
                            variant="ghost"
                            color={C.red}
                            disabled={blocked && !isSuperAdmin}
                            title={blocked ? `Blocked: ${cnt.active} active assignment(s)` : 'Delete'}
                            onClick={() => setConfirmDept(d)}
                          >
                            DELETE
                          </Btn>
                        </>
                      )}
                    </>
                  )}
                </div>

                {o && (
                  <div style={{ padding: '4px 14px 14px 38px' }}>
                    {g.items.length === 0 && noFn.length === 0 && (
                      <div style={{ fontFamily: exo, fontSize: 13, color: C.faint, paddingTop: 8 }}>
                        No functions or members yet.
                      </div>
                    )}
                    {g.items.map((f, fi) => (
                      <OrgFunction key={f.id} m={m} g={g} f={f} fi={fi} />
                    ))}

                    {noFn.length > 0 && (
                      <div
                        style={{ border: `1px dashed ${C.border}`, borderRadius: 6, padding: '8px 10px', marginTop: 8 }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Toggle open={isOpen(nfKey)} onClick={() => flip(nfKey)} label="No function" />
                          <span style={{ fontFamily: exo, fontSize: 14, fontWeight: 600, color: C.sec }}>
                            {d ? 'In this department, no function here' : 'No department, no function'}
                          </span>
                          <span style={meta}>{plural(noFn.length, 'PERSON')}</span>
                        </div>
                        {isOpen(nfKey) && (
                          <div style={{ margin: '6px 0 0 22px' }}>
                            {noFn.map(p => (
                              <OrgPerson
                                m={m}
                                key={p.id}
                                p={p}
                                k={`${nfKey}/${p.id}`}
                                onDetach={d ? () => pa.removeDepartment(p.id, d.id) : undefined}
                                detachTip={d ? `Take ${p.full_name} out of ${d.name}` : undefined}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {d && (assigned[d.id] || []).length > 0 && (
                      <div style={{ marginTop: 12 }}>
                        <div style={meta}>ASSIGNED STEPS</div>
                        {assigned[d.id].map(s => (
                          <div key={s.id} style={{ fontFamily: exo, fontSize: 13, color: C.sec, padding: '2px 0' }}>
                            {s.step_name}{' '}
                            <span style={{ color: C.faint }}>
                              · {s.process_name}
                              {s.client && s.client !== companyName ? ` · ${s.client}` : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </Panel>
            )
          })}
        </div>
      )}

      {pa.invites.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <Panel title={`AWAITING LOGIN · ${pa.invites.length}`}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <Th>NAME</Th>
                  <Th>NATIONAL ID</Th>
                  <Th>ROLE</Th>
                  <Th>REQUESTED USERNAME</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {pa.invites.map(i => (
                  <tr key={i.id}>
                    <Td style={{ color: C.text, fontWeight: 600 }}>{i.full_name}</Td>
                    <Td style={{ fontFamily: mono, fontSize: 13 }}>
                      {i.national_id || i.passport_number
                        ? `${i.nationality || ''} ${i.national_id || i.passport_number}${i.passport_number && !i.national_id ? ' (passport)' : ''}`
                        : '—'}
                    </Td>
                    <Td>{pa.roleBadge(i.portal_role)}</Td>
                    <Td style={{ fontFamily: mono, fontSize: 13 }}>{i.username || '—'}</Td>
                    <Td style={{ textAlign: 'right' }}>{pa.inviteActions(i)}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </div>
      )}

      {showRemoved && removed.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <Panel title={`REMOVED · ${removed.length}`}>
            <div style={{ padding: '4px 14px 10px' }}>
              {removed.map(p => (
                <OrgPerson key={p.id} m={m} p={p} k={`removed/${p.id}`} />
              ))}
            </div>
          </Panel>
        </div>
      )}
    </>
  )
}
