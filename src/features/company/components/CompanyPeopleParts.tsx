'use client'
import { C, Select, mono } from '@/shared/ui/kit'

export type Role =
  'logistics_director' | 'super_admin' | 'portal_admin' | 'logistics_manager' | 'stakeholder_admin' | 'stakeholder_user'
export const ROLE_LABEL: Record<Role, string> = {
  logistics_director: 'LOGISTICS DIRECTOR',
  super_admin: 'SUPER ADMIN',
  portal_admin: 'PORTAL ADMIN',
  logistics_manager: 'LOGISTICS MANAGER',
  stakeholder_admin: 'EXTERNAL ADMIN',
  stakeholder_user: 'INTERNAL USER',
}
export const ROLE_COLOR: Record<Role, string> = {
  logistics_director: '#EAB308',
  super_admin: C.purple,
  portal_admin: C.blue,
  logistics_manager: C.green,
  stakeholder_admin: C.orange,
  stakeholder_user: C.amber,
}

export interface Person {
  id: string
  full_name: string
  username: string | null
  email: string
  national_id: string | null
  passport_number: string | null
  nationality: string | null
  phone: string | null
  portal_role: Role | null
  department_id: string | null
  manager_id: string | null
  function_ids: string[] | null
  is_active: boolean
  is_protected: boolean
  removed_at: string | null
}
export interface Invite {
  id: string
  full_name: string
  username: string | null
  national_id: string | null
  passport_number: string | null
  nationality: string | null
  portal_role: Role
  department_id: string | null
  accepted_at: string | null
}
export interface Fn {
  id: string
  name: string
}
export interface Dept {
  id: string
  name: string
}
/** Departments a person is in (keys). */
export type DeptSel = Record<string, string[]>
export type SortKey = 'name' | 'username' | 'role' | 'departments' | 'functions' | 'manager' | 'status'

/** A person is identified by the country that issued their ID plus the ID number (National ID or passport). */

/** Pick-one-or-more chips: departments, or functions from the company's Functions list. */
export function ChipPick({
  items,
  value,
  onChange,
  empty,
}: {
  items: { id: string; name: string }[]
  value: string[]
  onChange: (v: string[]) => void
  empty: string
}) {
  if (items.length === 0) return <div style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>{empty}</div>
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {items.map(d => {
        const on = value.includes(d.id)
        return (
          <button
            key={d.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter(x => x !== d.id) : [...value, d.id])}
            style={{
              cursor: 'pointer',
              padding: '5px 10px',
              borderRadius: 4,
              fontSize: 13,
              border: `1px solid ${on ? C.blue : C.border}`,
              background: on ? `${C.blue}22` : 'transparent',
              color: on ? C.text : C.muted,
            }}
          >
            {on ? '✓ ' : ''}
            {d.name}
          </button>
        )
      })}
    </div>
  )
}
export function DeptToggle({
  depts,
  value,
  onChange,
}: {
  depts: Dept[]
  value: DeptSel
  onChange: (v: DeptSel) => void
}) {
  return (
    <ChipPick
      items={depts}
      value={Object.keys(value)}
      onChange={ids => onChange(Object.fromEntries(ids.map(i => [i, []])))}
      empty="THIS ORGANIZATION HAS NO DEPARTMENTS YET"
    />
  )
}

/** Departments shown in the people list: chips, removable, with an add menu. */
export function DeptChips({
  depts,
  value,
  editable,
  onAdd,
  onRemove,
  label,
}: {
  depts: Dept[]
  value: string[]
  editable: boolean
  onAdd: (id: string) => void
  onRemove: (id: string) => void
  label: (id: string) => string
}) {
  const name = (id: string) => depts.find(d => d.id === id)?.name || '?'
  const rest = depts.filter(d => !value.includes(d.id))
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
      {value.length === 0 && !editable && <span style={{ color: C.faint }}>—</span>}
      {value.map(id => (
        <span
          key={id}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            padding: '2px 8px',
            borderRadius: 4,
            border: `1px solid ${C.border}`,
            fontSize: 13,
            color: C.sec,
          }}
        >
          {label(id)}
          {editable && (
            <button
              type="button"
              onClick={() => onRemove(id)}
              title={`Remove from ${name(id)}`}
              aria-label={`Remove from ${name(id)}`}
              style={{
                background: 'none',
                border: 'none',
                color: C.faint,
                cursor: 'pointer',
                padding: 0,
                fontSize: 13,
                lineHeight: 1,
              }}
            >
              ×
            </button>
          )}
        </span>
      ))}
      {editable && rest.length > 0 && (
        <Select
          value=""
          onChange={v => {
            if (v) onAdd(v)
          }}
          placeholder="+ add"
          options={rest.map(d => ({ value: d.id, label: d.name }))}
          style={{ padding: '3px 6px', fontSize: 13, minWidth: 80, width: 'auto' }}
        />
      )}
    </div>
  )
}
