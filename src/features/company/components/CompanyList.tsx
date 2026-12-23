'use client'
import { Badge, Btn, C, Empty, Input, Panel, exo, mono } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { orgTypeLabel } from '@/shared/lib/orgType'
import type { Company } from '../lib/companies'
import type { Companies } from './useCompanies'

function CompanyRow({ m, c }: { m: Companies; c: Company }) {
  const lm = c.company_type === 'customer' ? m.lmOf(c.id) : null
  const active = c.id === m.selected
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => m.setSelected(c.id)}
      style={{
        display: 'block',
        width: '100%',
        textAlign: 'left',
        padding: '12px 14px',
        cursor: 'pointer',
        background: active ? 'rgba(99,102,241,0.08)' : 'transparent',
        border: 'none',
        borderLeft: `2px solid ${active ? C.indigo : 'transparent'}`,
        borderBottom: `1px solid ${C.border}`,
      }}
    >
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 4 }}>
        <Badge color={c.company_type === 'customer' ? C.green : C.orange}>{orgTypeLabel(c.company_type)}</Badge>
        <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>{c.tax_id}</span>
      </div>
      <div style={{ fontFamily: exo, fontWeight: 600, fontSize: 14, color: active ? C.text : C.sec }}>{c.name}</div>
      <div style={{ fontFamily: mono, fontSize: 12, color: C.muted, marginTop: 3 }}>
        {`${m.usersOf(c.id)} USERS · ${m.deptsOf(c.id)} DEPTS`}
        {c.company_type === 'customer' && (
          <>
            {' '}
            · LM:{' '}
            {lm ? `${lm.name}${lm.pending ? ' (no login yet)' : ''}` : <span style={{ color: C.amber }}>NONE</span>}
          </>
        )}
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
      {m.shown.map(c => (
        <CompanyRow key={c.id} m={m} c={c} />
      ))}
    </Panel>
  )
}
