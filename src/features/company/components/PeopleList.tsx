'use client'
import { Badge, Btn, C, Empty, Panel, Select, Td, Th, mono } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import { counted, isPlatformRole, nextSort, type Sort, type SortKey } from '../lib/people'
import CompanyFunctions from './CompanyFunctions'
import { Chips, PersonActions, RoleBadge } from './PeopleParts'
import type { PeopleM } from './useCompanyPeople'

function SortTh({ k, label, sort, onSort }: { k: SortKey; label: string; sort: Sort; onSort: (k: SortKey) => void }) {
  const on = sort.key === k
  return (
    <Th sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button
        type="button"
        onClick={() => onSort(k)}
        title={`Sort by ${label.toLowerCase()}`}
        style={{
          background: 'none',
          border: 'none',
          padding: 0,
          cursor: 'pointer',
          font: 'inherit',
          letterSpacing: 'inherit',
          color: on ? C.text : 'inherit',
          display: 'inline-flex',
          gap: 4,
          alignItems: 'center',
        }}
      >
        {label}
        <span style={{ opacity: on ? 1 : 0.35 }}>{on ? (sort.dir === 'asc' ? '▲' : '▼') : '↕'}</span>
      </button>
    </Th>
  )
}

function StateBadge({ p }: { p: { removed_at?: string | null; is_active?: boolean | null } }) {
  if (p.removed_at) return <Badge color={C.red}>REMOVED</Badge>
  return p.is_active ? <Badge color={C.green}>ACTIVE</Badge> : <Badge color={C.faint}>INACTIVE</Badge>
}

export default function PeopleList({ m }: { m: PeopleM }) {
  const {
    companyId,
    viewer,
    people,
    depts,
    fns,
    loading,
    userDepts,
    sort,
    setSort,
    showRemoved,
    setShowRemoved,
    listed,
  } = m
  const removedCount = people.filter(p => p.removed_at).length
  const SORTABLE: [SortKey, string][] = [
    ['name', 'NAME'],
    ['username', 'USERNAME'],
    ['role', 'ROLE'],
    ['departments', 'DEPARTMENTS'],
    ['functions', 'FUNCTION'],
    ['manager', 'MANAGER'],
    ['status', 'STATUS'],
  ]
  return (
    <>
      <Panel
        title={counted('PEOPLE', people.length - removedCount, m.why)}
        right={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {removedCount > 0 && (
              <Btn small variant="ghost" color={C.muted} onClick={() => setShowRemoved(v => !v)}>
                {showRemoved ? 'HIDE' : 'SHOW'} REMOVED ({removedCount})
              </Btn>
            )}
            {m.grantable.length > 0 && (
              <Btn small onClick={() => m.openAdd()}>
                + ADD PERSON
              </Btn>
            )}
          </div>
        }
      >
        {loading ? (
          <Waiting why={m.why} again={m.loadAll} />
        ) : listed.length === 0 ? (
          <Empty>NO ACTIVE USERS YET</Empty>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                {SORTABLE.map(([k, label]) => (
                  <SortTh key={k} k={k} label={label} sort={sort} onSort={k => setSort(nextSort(sort, k))} />
                ))}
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
                  <Td>{p.portal_role ? <RoleBadge a={m} role={p.portal_role} /> : '—'}</Td>
                  <Td>
                    <Chips
                      items={depts}
                      value={userDepts[p.id] || []}
                      editable={m.rights(p).change}
                      onAdd={id => m.addDepartment(p.id, id)}
                      onRemove={id => m.removeDepartment(p.id, id)}
                    />
                  </Td>
                  <Td>
                    <Chips
                      items={fns}
                      value={(p.function_ids || []).filter(id => fns.some(f => f.id === id))}
                      editable={m.rights(p).change}
                      onAdd={id => m.setFunctions(p, [...(p.function_ids || []), id])}
                      onRemove={id =>
                        m.setFunctions(
                          p,
                          (p.function_ids || []).filter(x => x !== id),
                        )
                      }
                    />
                  </Td>
                  <Td>
                    {m.rights(p).change ? (
                      <Select
                        value={p.manager_id || ''}
                        onChange={v => m.setManager(p.id, v)}
                        placeholder="Top Management"
                        options={m.managerOptions(p.id)}
                        style={{ padding: '4px 8px', fontSize: 13, minWidth: 140 }}
                      />
                    ) : (
                      m.personName(p.manager_id)
                    )}
                  </Td>
                  <Td>
                    <StateBadge p={p} />
                  </Td>
                  <Td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <PersonActions a={m} p={p} directors />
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
          isPlatformRole(viewer.role) ||
          (viewer.ownCompany && (viewer.role === 'logistics_manager' || viewer.role === 'stakeholder_admin'))
        }
        onChanged={m.loadAll}
      />
    </>
  )
}
