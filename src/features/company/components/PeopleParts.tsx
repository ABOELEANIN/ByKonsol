'use client'
// Small parts of the people screens: role badge, chips, ID fields, and the buttons of a person or an invitation.
import { Badge, Btn, C, Field, Input, Panel, Select, Td, Th, mono } from '@/shared/ui/kit'
import type { Invite, Item, Person, Role } from '../lib/people'
import type { PeopleAdmin } from './usePeopleAdmin'

export const ROLE_COLOR: Record<Role, string> = {
  logistics_director: '#EAB308',
  super_admin: C.purple,
  portal_admin: C.blue,
  logistics_manager: C.green,
  stakeholder_admin: C.orange,
  stakeholder_user: C.amber,
}

export function RoleBadge({ a, role }: { a: PeopleAdmin; role: Role | null }) {
  if (!role) return null
  const external = role === 'stakeholder_user' && !a.internal
  return <Badge color={external ? '#2DD4BF' : ROLE_COLOR[role]}>{a.roleLabel(role)}</Badge>
}

export function IdFields({ v, set }: { v: Record<string, string>; set: (k: string, val: string) => void }) {
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: '130px 90px 1fr', gap: 10 }}>
        <Field label="ID TYPE">
          <Select
            value={v.id_type || 'NID'}
            onChange={x => set('id_type', x)}
            options={[
              { value: 'NID', label: 'National ID' },
              { value: 'PASSPORT', label: 'Passport' },
            ]}
          />
        </Field>
        <Field label="ISSUED IN">
          <Input
            maxLength={2}
            value={v.id_country || ''}
            onChange={e => set('id_country', e.target.value.toUpperCase())}
            placeholder="EG"
          />
        </Field>
        <Field label="NUMBER">
          <Input
            value={v.id_number || ''}
            onChange={e => set('id_number', e.target.value)}
            placeholder={v.id_type === 'PASSPORT' ? 'A12345678' : '14 digits'}
          />
        </Field>
      </div>
      <div style={{ fontFamily: mono, fontSize: 12, color: C.muted, letterSpacing: '0.03em', marginTop: -6 }}>
        ONE PERSON PER COUNTRY + ID NUMBER ACROSS THE WHOLE PORTAL
      </div>
    </>
  )
}

/** Pick-one-or-more chips: departments, or functions of the organization. */
export function ChipPick({
  items,
  value,
  onChange,
  empty,
}: {
  items: Item[]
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

/** Removable chips with an add menu (departments or functions of a person). */
export function Chips({
  items,
  value,
  editable,
  onAdd,
  onRemove,
}: {
  items: Item[]
  value: string[]
  editable: boolean
  onAdd: (id: string) => void
  onRemove: (id: string) => void
}) {
  const name = (id: string) => items.find(d => d.id === id)?.name || '?'
  const rest = items.filter(d => !value.includes(d.id))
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
          {name(id)}
          {editable && (
            <button
              type="button"
              onClick={() => onRemove(id)}
              title={`Remove ${name(id)}`}
              aria-label={`Remove ${name(id)}`}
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

type ActionProps = { a: PeopleAdmin; p: Person; directors?: boolean }
/** Giving a person one of the two leading roles */
function RoleButtons({ a, p, directors }: ActionProps) {
  const can = a.rights(p)
  const isDirector = directors && p.portal_role === 'logistics_director'
  return (
    <>
      {directors && can.makeDirector && (
        <Btn
          small
          variant="ghost"
          color={ROLE_COLOR.logistics_director}
          onClick={() => a.makeDirector(p.id)}
          title="Make this person a Logistics Director"
        >
          MAKE LD
        </Btn>
      )}
      {can.makeManager && !isDirector && (
        <Btn
          small
          variant="ghost"
          color={C.green}
          onClick={() => a.makeManager(p.id)}
          title="Replaces the current logistics manager and transfers everything they own"
        >
          MAKE LM
        </Btn>
      )}
    </>
  )
}
/** Switching a person off, taking them out, and back in */
function StateButtons({ a, p }: ActionProps) {
  const can = a.rights(p)
  return (
    <>
      {can.switchOff && (
        <Btn small variant="ghost" color={p.is_active ? C.amber : C.green} onClick={() => a.toggleActive(p)}>
          {p.is_active ? 'DEACTIVATE' : 'REACTIVATE'}
        </Btn>
      )}
      {can.remove && (
        <Btn small variant="ghost" color={C.red} onClick={() => a.setRemoving(p)}>
          REMOVE
        </Btn>
      )}
      {can.restore && (
        <Btn small variant="ghost" color={C.green} onClick={() => a.toggleActive(p)}>
          RESTORE
        </Btn>
      )}
    </>
  )
}

/** The buttons of a person. The user card in Users (`directors`) also makes Logistics Directors. */
export function PersonActions({ a, p, directors = false }: ActionProps) {
  const can = a.rights(p)
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: directors ? undefined : 'wrap' }}>
      <RoleButtons a={a} p={p} directors={directors} />
      {can.edit && (
        <Btn small variant="ghost" color={C.sec} onClick={() => a.openEdit(p)}>
          EDIT
        </Btn>
      )}
      {can.resetPassword && (
        <Btn
          small
          variant="ghost"
          color={C.blue}
          onClick={() => a.setResetting(p)}
          title="Set a temporary password; they choose their own at next sign-in"
        >
          RESET PASSWORD
        </Btn>
      )}
      <StateButtons a={a} p={p} />
    </div>
  )
}

function InviteActions({ a, i }: { a: PeopleAdmin; i: Invite }) {
  const can = a.inviteRights(i)
  if (!can.login) return null
  return (
    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
      <Btn small onClick={() => a.openLogin(i)}>
        CREATE LOGIN
      </Btn>
      {can.remove && (
        <Btn small variant="ghost" color={C.red} onClick={() => a.cancelInvite(i)}>
          REMOVE
        </Btn>
      )}
    </div>
  )
}

/** Invited people who have no login yet. */
export function Invites({ a }: { a: PeopleAdmin }) {
  if (!a.invites.length) return null
  return (
    <Panel title={`AWAITING LOGIN · ${a.invites.length}`}>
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
          {a.invites.map(i => (
            <tr key={i.id}>
              <Td style={{ color: C.text, fontWeight: 600 }}>{i.full_name}</Td>
              <Td style={{ fontFamily: mono, fontSize: 13 }}>
                {i.national_id || i.passport_number
                  ? `${i.nationality || ''} ${i.national_id || i.passport_number}${i.passport_number && !i.national_id ? ' (passport)' : ''}`
                  : '—'}
              </Td>
              <Td>
                <RoleBadge a={a} role={i.portal_role} />
              </Td>
              <Td style={{ fontFamily: mono, fontSize: 13 }}>{i.username || '—'}</Td>
              <Td style={{ textAlign: 'right' }}>
                <InviteActions a={a} i={i} />
              </Td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  )
}
