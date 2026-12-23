'use client'
import { Btn, C, mono } from '@/shared/ui/kit'
import { ROLE_LABELS } from '@/shared/lib/roleLabel'
import { STATUS_LABELS, isFiltering, type Filters, type Status, type ULCompany } from '../lib/logins'
import type { Role } from '../lib/people'
import { selectStyle as sel } from './loginListStyles'

const ROLES: Role[] = [
  'super_admin',
  'portal_admin',
  'logistics_manager',
  'logistics_director',
  'stakeholder_admin',
  'stakeholder_user',
]
const STATUSES = ['active', 'temp', 'awaiting', 'inactive', 'removed'] as const satisfies Status[]
const KINDS = [
  { kind: 'all', label: 'ALL ORGANIZATIONS', color: C.blue },
  { kind: 'platform', label: 'PLATFORM', color: C.purple },
  { kind: 'customer', label: 'PORTAL CUSTOMERS', color: C.blue },
  { kind: 'stakeholder', label: 'EXTERNAL ORGANIZATIONS', color: C.orange },
] as const

function Chip({ on, label, color, onClick }: { on: boolean; label: string; color: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      style={{
        background: on ? `${color}1f` : 'transparent',
        border: `1px solid ${on ? color : 'var(--byk-border)'}`,
        color: on ? color : C.sec,
        borderRadius: 999,
        padding: '5px 12px',
        fontFamily: mono,
        fontSize: 12,
        letterSpacing: '0.03em',
        cursor: 'pointer',
      }}
    >
      {label}
    </button>
  )
}

export function LoginFilters({
  f,
  set,
  companies,
  people: total,
  organizations,
  allOpen,
  onClear,
  onToggleAll,
}: {
  f: Filters
  set: (part: Partial<Filters>) => void
  companies: ULCompany[]
  /** how many are shown */
  people: number
  organizations: number
  allOpen: boolean
  onClear: () => void
  onToggleAll: () => void
}) {
  return (
    <div
      style={{
        background: 'var(--byk-surface)',
        border: '1px solid var(--byk-border)',
        borderRadius: 10,
        padding: 14,
        marginBottom: 14,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          value={f.q}
          onChange={e => set({ q: e.target.value })}
          placeholder="Filter by name, username, email, department or organization"
          aria-label="Filter people"
          style={{ ...sel, flex: '1 1 280px', minWidth: 200 }}
        />
        <select
          aria-label="Organization"
          value={f.company}
          onChange={e => set({ company: e.target.value })}
          style={sel}
        >
          <option value="">All organizations</option>
          {companies.map(c => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select aria-label="Role" value={f.role} onChange={e => set({ role: e.target.value as Role | '' })} style={sel}>
          <option value="">All roles</option>
          {ROLES.map(r => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
        <select
          aria-label="Status"
          value={f.status}
          onChange={e => set({ status: e.target.value as Status | '' })}
          style={sel}
        >
          <option value="">All statuses</option>
          {STATUSES.map(s => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </select>
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        {KINDS.map(k => (
          <Chip
            key={k.kind}
            on={f.kind === k.kind}
            label={k.label}
            color={k.color}
            onClick={() => set({ kind: k.kind })}
          />
        ))}
        <span style={{ flex: 1 }} />
        <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>
          {total} {total === 1 ? 'PERSON' : 'PEOPLE'} IN {organizations}{' '}
          {organizations === 1 ? 'ORGANIZATION' : 'ORGANIZATIONS'}
        </span>
        {isFiltering(f) && (
          <Btn small variant="ghost" color={C.muted} onClick={onClear}>
            CLEAR FILTERS
          </Btn>
        )}
        <Btn small variant="ghost" color={C.sec} onClick={onToggleAll}>
          {allOpen ? 'COLLAPSE ALL' : 'EXPAND ALL'}
        </Btn>
      </div>
    </div>
  )
}
