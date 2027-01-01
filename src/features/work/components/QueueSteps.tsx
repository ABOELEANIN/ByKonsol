'use client'
// The steps of a portal: the filters and one table for each organization.
import Link from '@/shared/lib/nav'
import { Badge, C, Empty, Input, Panel, STATUS_COLORS, Select, Td, Th, mono } from '@/shared/ui/kit'
import { dayText } from '@/shared/lib/when'
import { isLate, type QueueRow } from '../lib/queue'
import type { Queue } from './useQueue'

export function QueueFilters({ m }: { m: Queue }) {
  return (
    <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
      <Input
        value={m.q}
        onChange={e => m.setQ(e.target.value)}
        placeholder="Search step, shipment, process…"
        style={{ maxWidth: 280 }}
      />
      <Select
        value={m.company}
        onChange={m.setCompany}
        placeholder="All organizations"
        options={m.companies.map(([id, n]) => ({ value: id, label: n }))}
        style={{ maxWidth: 220 }}
      />
      <Select
        value={m.status}
        onChange={m.setStatus}
        options={[
          { value: 'OPEN', label: 'Open' },
          { value: 'PENDING', label: 'Pending' },
          { value: 'IN_PROGRESS', label: 'In progress' },
          { value: 'COMPLETED', label: 'Completed' },
          { value: 'ALL', label: 'All statuses' },
        ]}
        style={{ maxWidth: 160 }}
      />
    </div>
  )
}

function StepRow({ m, r }: { m: Queue; r: QueueRow }) {
  return (
    <tr>
      <Td style={{ color: C.text, fontWeight: 600 }}>
        {r.step_name}
        {r.function_name && (
          <div style={{ fontFamily: mono, fontSize: 12, color: C.blue, fontWeight: 400 }}>
            {r.function_name.toUpperCase()}
          </div>
        )}
      </Td>
      <Td>
        <div>{r.process_name}</div>
        <div style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>{r.phase_name}</div>
      </Td>
      <Td style={{ fontFamily: mono, fontSize: 13 }}>{r.shipment_reference}</Td>
      {m.showDepartment && <Td>{r.department_name}</Td>}
      <Td style={{ fontFamily: mono, fontSize: 12, color: isLate(r) ? C.red : C.muted }}>
        {r.due_at ? dayText(r.due_at) : '—'}
      </Td>
      <Td>
        <Badge color={STATUS_COLORS[r.status] || C.sec}>{r.status.replace('_', ' ')}</Badge>
      </Td>
      <Td>{r.has_form ? r.record_count : <span style={{ color: C.faint }}>—</span>}</Td>
      <Td style={{ textAlign: 'end' }}>
        <Link
          href={`/portal/${r.shipment_step_id}${m.actingAs ? `?as=${m.actingAs}` : ''}`}
          style={{
            fontFamily: mono,
            fontSize: 12,
            color: C.blue,
            textDecoration: 'none',
            letterSpacing: '0.03em',
          }}
        >
          OPEN →
        </Link>
      </Td>
    </tr>
  )
}

/** Why the list is empty, or nothing when it is not. */
function emptyText(m: Queue) {
  if (m.loading) return 'LOADING…'
  if (!m.depts.length) return 'YOU ARE NOT IN A DEPARTMENT YET — ASK YOUR LOGISTICS MANAGER TO ADD YOU TO ONE'
  if (!m.inTab.length) return 'NOTHING ASSIGNED TO THIS DEPARTMENT YET'
  return m.groups.length ? '' : 'NO STEPS MATCH THESE FILTERS'
}

export function QueueSteps({ m }: { m: Queue }) {
  const empty = emptyText(m)
  if (empty)
    return (
      <Panel>
        <Empty>{empty}</Empty>
      </Panel>
    )
  return m.groups.map(g => (
    <Panel key={g.id} title={`${g.name.toUpperCase()} · ${g.items.length}`} style={{ marginBottom: 12 }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <Th>STEP</Th>
            <Th>PROCESS / PHASE</Th>
            <Th>SHIPMENT</Th>
            {m.showDepartment && <Th>DEPARTMENT</Th>}
            <Th>DUE</Th>
            <Th>STATUS</Th>
            <Th>RECORDS</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {g.items.map(r => (
            <StepRow key={r.shipment_step_id + r.department_id} m={m} r={r} />
          ))}
        </tbody>
      </table>
    </Panel>
  ))
}
