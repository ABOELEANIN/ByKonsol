'use client'

import { Badge, C, Select, exo, mono } from '@/shared/ui/kit'
import type { Person } from '../lib/people'
import { Chips, PersonActions, RoleBadge } from './PeopleParts'
import { meta, Toggle } from './OrganisationClientParts'
import type { OrgM } from './useOrganisation'

type Props = {
  m: OrgM
  p: Person
  k: string
  onDetach?: () => void
  detachTip?: string
}
const TakeOut = ({ onDetach, detachTip }: Pick<Props, 'onDetach' | 'detachTip'>) => (
  <button
    type="button"
    onClick={onDetach}
    title={detachTip}
    style={{
      background: 'none',
      border: 'none',
      color: C.faint,
      cursor: 'pointer',
      fontFamily: mono,
      fontSize: 12,
    }}
  >
    TAKE OUT
  </button>
)
/** Whether the person can sign in: working, switched off, or removed */
function StateBadge({ p }: { p: Person }) {
  if (p.removed_at) return <Badge color={C.red}>REMOVED</Badge>
  return p.is_active ? <Badge color={C.green}>ACTIVE</Badge> : <Badge color={C.faint}>INACTIVE</Badge>
}
type Part = { m: OrgM; p: Person; editable: boolean }
const Manager = ({ m: { pa }, p, editable }: Part) =>
  editable ? (
    <Select
      value={p.manager_id || ''}
      onChange={v => pa.setManager(p.id, v)}
      placeholder="Top Management"
      options={pa.managerOptions(p.id)}
      style={{ padding: '4px 8px', fontSize: 13, minWidth: 160 }}
    />
  ) : (
    <span style={{ fontSize: 13, color: C.sec }}>{pa.personName(p.manager_id)}</span>
  )
const Opened = ({ m, p, editable }: Part) => {
  const { pa, deptsOf, fnsOf, deptItems, fnItems } = m
  const held = p.function_ids || []
  return (
    <div style={{ marginBlock: '8px 2px', marginInline: '24px 0', display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
        <div>
          <div style={meta}>USERNAME</div>
          <div style={{ fontFamily: mono, fontSize: 13, color: C.sec, marginTop: 3 }}>{p.username || p.email}</div>
        </div>
        <div>
          <div style={meta}>DEPARTMENTS</div>
          <div style={{ marginTop: 3 }}>
            <Chips
              items={deptItems}
              value={deptsOf(p)}
              editable={editable}
              onAdd={id => pa.addDepartment(p.id, id)}
              onRemove={id => pa.removeDepartment(p.id, id)}
            />
          </div>
        </div>
        <div>
          <div style={meta}>FUNCTIONS</div>
          <div style={{ marginTop: 3 }}>
            <Chips
              items={fnItems}
              value={fnsOf(p)}
              editable={editable}
              onAdd={id => pa.setFunctions(p, [...held, id])}
              onRemove={id =>
                pa.setFunctions(
                  p,
                  held.filter(x => x !== id),
                )
              }
            />
          </div>
        </div>
        <div>
          <div style={meta}>MANAGER</div>
          <div style={{ marginTop: 3 }}>
            <Manager m={m} p={p} editable={editable} />
          </div>
        </div>
      </div>
      <PersonActions a={pa} p={p} />
    </div>
  )
}

/** One person, folded or open, with the same actions as the card in Users. */
export function OrgPerson({ m, p, k, onDetach, detachTip }: Props) {
  const { pa, isOpen, flip } = m
  const o = isOpen(k)
  const editable = pa.rights(p).change
  return (
    <div
      style={{
        borderTop: `1px solid ${C.border}`,
        paddingBlock: '7px',
        paddingInline: '2px 0',
        opacity: p.is_active || p.removed_at ? 1 : 0.6,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Toggle open={o} onClick={() => flip(k)} label={p.full_name} />
        <span style={{ fontFamily: exo, fontSize: 14, fontWeight: 600, color: C.text }}>{p.full_name}</span>
        {p.is_protected && (
          <span style={{ color: C.purple, fontSize: 12 }} title="Protected account">
            ◆
          </span>
        )}
        <RoleBadge a={pa} role={p.portal_role} />
        <StateBadge p={p} />
        {!o && (
          <span style={meta}>
            {p.username || p.email} · MANAGER: {pa.personName(p.manager_id)}
          </span>
        )}
        <span style={{ flex: 1 }} />
        {onDetach && editable && <TakeOut onDetach={onDetach} detachTip={detachTip} />}
      </div>
      {o && <Opened m={m} p={p} editable={editable} />}
    </div>
  )
}
