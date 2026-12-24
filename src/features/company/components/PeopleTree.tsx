'use client'
import type { PeopleM } from './useCompanyPeople'
import { Btn, C, Panel, mono } from '@/shared/ui/kit'
import type { Person } from '../lib/people'
import { Invites, RoleBadge } from './PeopleParts'

const PersonNotes = ({ p, noManager }: { p: Person; noManager: boolean }) => (
  <>
    {!p.is_active && <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>INACTIVE</span>}
    {noManager && (
      <span style={{ fontFamily: mono, fontSize: 12, color: C.amber }}>MANAGER REMOVED — CHOOSE A NEW ONE</span>
    )}
  </>
)

export default function PeopleTree({ m }: { m: PeopleM }) {
  const { people, loading, folded, setFolded, deptNames: deptNamesOf, fnNames } = m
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
            const deptNames = [deptNamesOf(p).join(', '), fnNames(p).join(', ')].filter(Boolean).join(' · ')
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
                  <RoleBadge a={m} role={p.portal_role} />
                  {deptNames && <span style={{ fontSize: 13, color: C.muted }}>{deptNames}</span>}
                  <PersonNotes p={p} noManager={!!p.manager_id && !ids.has(p.manager_id)} />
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

      <Invites a={m} />
    </>
  )
}
