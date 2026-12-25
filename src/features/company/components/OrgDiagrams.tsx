'use client'

import { plural } from '@/shared/lib/format'
import type { ReactNode } from 'react'
import { C, exo } from '@/shared/ui/kit'
import { reportingTree, type ReportNode } from '../lib/orgTree'
import { meta } from './OrganisationClientParts'
import type { Person } from '../lib/people'
import { RoleBadge } from './PeopleParts'
import type { OrgM } from './useOrganisation'
import { Sign } from '@/shared/ui/Sign'

function NodeName({ children }: { children: ReactNode }) {
  return <div style={{ fontFamily: exo, fontWeight: 700, fontSize: 13, color: C.text }}>{children}</div>
}

type Group = OrgM['groups'][number]

function DeptNode({ g, members }: { g: Group; members: number }) {
  const d = g.dept
  return (
    <div
      className="byk-node"
      style={{
        borderColor: d?.is_mandatory ? C.blue : undefined,
        opacity: d && !d.is_active ? 0.5 : 1,
      }}
    >
      <NodeName>
        {d?.is_mandatory && <Sign name="lock" />} {d ? d.name : 'Not in a department'}
      </NodeName>
      <div style={meta}>
        {plural(g.items.length, 'FUNCTION')} · {plural(members, 'MEMBER')}
      </div>
    </div>
  )
}

/** The organization, its departments, their functions and who has them. */
export function DeptDiagram({ m }: { m: OrgM }) {
  const { companyName, live, groups, deptsOf, unplaced, holders } = m
  return (
    <div className="byk-tree" tabIndex={0}>
      <ul>
        <li>
          <div className="byk-node" style={{ borderColor: C.blue, textAlign: 'center' }}>
            <NodeName>{companyName}</NodeName>
            <div style={meta}>{plural(live.length, 'PERSON')}</div>
          </div>
          {groups.length > 0 && (
            <ul>
              {groups.map(g => {
                const d = g.dept
                const ppl = d ? live.filter(p => deptsOf(p).includes(d.id)) : unplaced
                const noFn = d ? ppl.filter(p => !g.items.some(f => (p.function_ids || []).includes(f.id))) : unplaced
                return (
                  <li key={g.key}>
                    <DeptNode g={g} members={ppl.length} />
                    {(g.items.length > 0 || noFn.length > 0) && (
                      <div className="byk-stack">
                        {g.items.map(f => {
                          const hs = holders(f.id)
                          return (
                            <div key={f.id} className="byk-node" style={{ opacity: f.is_active ? 1 : 0.5 }}>
                              <div style={{ fontFamily: exo, fontWeight: 600, fontSize: 12, color: C.blue }}>
                                {f.name}
                                {f.module_code ? ` · ${f.module_code}` : ''}
                              </div>
                              {hs.length === 0 ? (
                                <div style={{ ...meta, fontSize: 11 }}>NOBODY YET</div>
                              ) : (
                                hs.map(p => (
                                  <div
                                    key={p.id}
                                    style={{ fontSize: 12, color: p.is_active ? C.sec : C.faint, marginTop: 2 }}
                                  >
                                    • {p.full_name}
                                  </div>
                                ))
                              )}
                            </div>
                          )
                        })}
                        {noFn.length > 0 && (
                          <div className="byk-node" style={{ borderStyle: 'dashed' }}>
                            <div style={{ fontFamily: exo, fontWeight: 600, fontSize: 12, color: C.faint }}>
                              No function
                            </div>
                            {noFn.map(p => (
                              <div key={p.id} style={{ fontSize: 12, color: C.sec, marginTop: 2 }}>
                                • {p.full_name}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </li>
      </ul>
    </div>
  )
}

/** One person with everybody who reports to them. */
function Report({ m, node }: { m: OrgM; node: ReportNode<Person> }): ReactNode {
  const { depts, fns, deptsOf, fnsOf, pa } = m
  const p = node.person
  const where = [
    deptsOf(p)
      .map(id => depts.find(d => d.id === id)?.name)
      .filter(Boolean)
      .join(', '),
    fnsOf(p)
      .map(id => fns.find(f => f.id === id)?.name)
      .filter(Boolean)
      .join(', '),
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <li>
      <div className="byk-node" style={{ opacity: p.is_active ? 1 : 0.5 }}>
        <NodeName>{p.full_name}</NodeName>
        <div style={{ marginTop: 3 }}>
          <RoleBadge a={pa} role={p.portal_role} />
        </div>
        {where && <div style={{ fontSize: 11, color: C.muted, marginTop: 3 }}>{where}</div>}
      </div>
      {node.reports.length > 0 && (
        <ul>
          {node.reports.map(k => (
            <Report key={k.person.id} m={m} node={k} />
          ))}
        </ul>
      )}
    </li>
  )
}

/** Who reports to whom. */
export function ReportingDiagram({ m }: { m: OrgM }) {
  const { companyName, live } = m
  const roots = reportingTree(live)
  return (
    <div className="byk-tree" tabIndex={0}>
      <ul>
        <li>
          <div className="byk-node" style={{ borderColor: C.blue, textAlign: 'center' }}>
            <NodeName>Top Management</NodeName>
            <div style={meta}>{companyName}</div>
          </div>
          {roots.length > 0 && (
            <ul>
              {roots.map(r => (
                <Report key={r.person.id} m={m} node={r} />
              ))}
            </ul>
          )}
        </li>
      </ul>
    </div>
  )
}
