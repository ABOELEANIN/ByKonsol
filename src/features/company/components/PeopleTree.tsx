'use client'
import type { PeopleM } from './useCompanyPeople'
import { Badge, Btn, C, Panel, Td, Th, mono } from '@/shared/ui/kit'
import { Person } from './CompanyPeopleParts'

export default function PeopleTree({ m }: { m: PeopleM }) {
  const {
    viewerRole,
    ownCompany,
    people,
    invites,
    loading,
    setLoginFor,
    setForm,
    userDepts,
    folded,
    setFolded,
    roleLabel,
    roleColor,
    isPlatform,
    deptLabel,
    fnNames,
    cancelInvite,
  } = m
  return (
    <>
      {/* Reporting lines, built from each person's Manager */}
      {!loading &&
        people.some(p => !p.removed_at) &&
        (() => {
          const inChart = people.filter(p => !p.removed_at)
          const ids = new Set(inChart.map(p => p.id))
          const kids = (id: string) =>
            inChart.filter(p => p.manager_id === id).sort((a, b) => a.full_name.localeCompare(b.full_name))
          // Top of the chain: no manager, or a manager who is no longer here
          const roots = inChart
            .filter(p => !p.manager_id || !ids.has(p.manager_id))
            .sort((a, b) => a.full_name.localeCompare(b.full_name))
          const team = (id: string): number => kids(id).reduce((n, k) => n + 1 + team(k.id), 0)
          const toggle = (id: string) =>
            setFolded(f => {
              const n = new Set(f)
              if (n.has(id)) n.delete(id)
              else n.add(id)
              return n
            })
          const Node = ({ p, depth }: { p: Person; depth: number }) => {
            const direct = kids(p.id)
            const shut = folded.has(p.id)
            const deptNames = [(userDepts[p.id] || []).map(id => deptLabel(p.id, id)).join(', '), fnNames(p).join(', ')]
              .filter(Boolean)
              .join(' · ')
            return (
              <div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '6px 0',
                    marginLeft: depth * 26,
                    opacity: p.is_active ? 1 : 0.5,
                  }}
                >
                  {direct.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => toggle(p.id)}
                      aria-expanded={!shut}
                      aria-label={`${shut ? 'Show' : 'Hide'} ${p.full_name}'s team`}
                      style={{
                        width: 18,
                        height: 18,
                        border: `1px solid ${C.border}`,
                        borderRadius: 4,
                        background: C.bg,
                        color: C.sec,
                        cursor: 'pointer',
                        fontSize: 12,
                        lineHeight: 1,
                        padding: 0,
                      }}
                    >
                      {shut ? '+' : '−'}
                    </button>
                  ) : (
                    <span style={{ width: 18, textAlign: 'center', color: C.faint }}>•</span>
                  )}
                  <span style={{ fontWeight: 600, color: C.text, fontSize: 14 }}>{p.full_name}</span>
                  {p.portal_role && <Badge color={roleColor(p.portal_role)}>{roleLabel(p.portal_role)}</Badge>}
                  {deptNames && <span style={{ fontSize: 13, color: C.muted }}>{deptNames}</span>}
                  {!p.is_active && <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>INACTIVE</span>}
                  {p.manager_id && !ids.has(p.manager_id) && (
                    <span style={{ fontFamily: mono, fontSize: 12, color: C.amber }}>
                      MANAGER REMOVED — CHOOSE A NEW ONE
                    </span>
                  )}
                  {direct.length > 0 && (
                    <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>
                      {direct.length} DIRECT · {team(p.id)} IN TEAM
                    </span>
                  )}
                </div>
                {!shut && direct.length > 0 && (
                  <div style={{ marginLeft: depth * 26 + 8, borderLeft: `1px solid ${C.border}`, paddingLeft: 0 }}>
                    {direct.map(k => (
                      <Node key={k.id} p={k} depth={1} />
                    ))}
                  </div>
                )}
              </div>
            )
          }
          return (
            <Panel
              title={`HIERARCHY · ${roots.length} AT THE TOP`}
              right={
                <div style={{ display: 'flex', gap: 6 }}>
                  <Btn small variant="ghost" color={C.muted} onClick={() => setFolded(new Set())}>
                    EXPAND ALL
                  </Btn>
                  <Btn
                    small
                    variant="ghost"
                    color={C.muted}
                    onClick={() => setFolded(new Set(inChart.filter(p => kids(p.id).length).map(p => p.id)))}
                  >
                    COLLAPSE ALL
                  </Btn>
                </div>
              }
            >
              <div style={{ padding: '10px 16px 14px' }}>
                <div
                  style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em', marginBottom: 4 }}
                >
                  TOP MANAGEMENT
                </div>
                {roots.map(r => (
                  <Node key={r.id} p={r} depth={0} />
                ))}
              </div>
            </Panel>
          )
        })()}

      {invites.length > 0 && (
        <Panel title={`AWAITING LOGIN · ${invites.length}`}>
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
              {invites.map(i => (
                <tr key={i.id}>
                  <Td style={{ color: C.text, fontWeight: 600 }}>{i.full_name}</Td>
                  <Td style={{ fontFamily: mono, fontSize: 13 }}>
                    {i.national_id || i.passport_number
                      ? `${i.nationality || ''} ${i.national_id || i.passport_number}${i.passport_number && !i.national_id ? ' (passport)' : ''}`
                      : '—'}
                  </Td>
                  <Td>
                    <Badge color={roleColor(i.portal_role)}>{roleLabel(i.portal_role)}</Badge>
                  </Td>
                  <Td style={{ fontFamily: mono, fontSize: 13 }}>{i.username || '—'}</Td>
                  <Td style={{ textAlign: 'right' }}>
                    {(isPlatform ||
                      (viewerRole === 'logistics_manager' && i.portal_role !== 'logistics_manager') ||
                      (viewerRole === 'stakeholder_admin' && i.portal_role === 'stakeholder_user')) && (
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                        <Btn
                          small
                          onClick={() => {
                            setLoginFor(i)
                            setForm({ username: i.username || '' })
                          }}
                        >
                          CREATE LOGIN
                        </Btn>
                        {(isPlatform || ownCompany) && (
                          <Btn small variant="ghost" color={C.red} onClick={() => cancelInvite(i)}>
                            REMOVE
                          </Btn>
                        )}
                      </div>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
    </>
  )
}
