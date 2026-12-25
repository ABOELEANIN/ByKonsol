'use client'
import { Badge, Btn, C, Empty, Input, Panel, exo, mono } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { directoryLabel, orgTypeLabel } from '@/shared/lib/orgType'
import type { Company, Manager } from '../lib/companies'
import type { Companies } from './useCompanies'

const badgeColor = (type: Company['company_type']) => (type === 'customer' ? C.green : type ? C.orange : C.sec)

function ManagerIn({ lm }: { lm: Manager | null }) {
  return (
    <> · LM: {lm ? `${lm.name}${lm.pending ? ' (no login yet)' : ''}` : <span style={{ color: C.amber }}>NONE</span>}</>
  )
}

function CompanyRow({ m, c }: { m: Companies; c: Company }) {
  const active = c.id === m.selected
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => m.setSelected(c.id)}
      style={{
        display: 'block',
        width: '100%',
        textAlign: 'start',
        padding: '12px 14px',
        cursor: 'pointer',
        background: active ? 'rgba(99,102,241,0.08)' : 'transparent',
        border: 'none',
        borderInlineStart: `2px solid ${active ? C.indigo : 'transparent'}`,
        borderBottom: `1px solid ${C.border}`,
      }}
    >
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 4 }}>
        <Badge color={badgeColor(c.company_type)}>{directoryLabel(c.company_type)}</Badge>
        <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>{c.tax_id}</span>
      </div>
      <div style={{ fontFamily: exo, fontWeight: 600, fontSize: 14, color: active ? C.text : C.sec }}>{c.name}</div>
      <div style={{ fontFamily: mono, fontSize: 12, color: C.muted, marginTop: 3 }}>
        {c.company_type ? `${m.usersOf(c.id)} USERS · ${m.deptsOf(c.id)} DEPTS` : c.country_code}
        {c.company_type === 'customer' && <ManagerIn lm={m.lmOf(c.id)} />}
      </div>
    </button>
  )
}

/** The organizations, with a search and a filter by type. */
export function CompanyList({ m }: { m: Companies }) {
  return (
    <Panel>
      <div
        style={{
          padding: 12,
          borderBottom: `1px solid ${C.border}`,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        <Input value={m.search} onChange={e => m.setSearch(e.target.value)} placeholder="Search name or Tax ID…" />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {(['all', 'customer', 'stakeholder'] as const).map(f => (
            <Btn
              key={f}
              small
              variant={m.filter === f ? 'solid' : 'ghost'}
              color={C.indigo}
              onClick={() => m.setFilter(f)}
            >
              {orgTypeLabel(f)}
            </Btn>
          ))}
        </div>
      </div>
      {!m.asked ? <Waiting why={m.why} again={m.load} /> : <NoAnswer why={m.why} again={m.load} />}
      {m.asked && m.shown.length === 0 && <Empty>NO ORGANIZATIONS</Empty>}
      <NoAnswer why={m.found.why} again={m.found.again} />
      {m.shown.map(c => (
        <CompanyRow key={c.id} m={m} c={c} />
      ))}
    </Panel>
  )
}
