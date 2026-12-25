'use client'
// The parts of a department portal: its tabs, the figures, and the figures by department or process.
import { C, Panel, Td, Th, mono, orb } from '@/shared/ui/kit'
import { ALL, isLate, isOpen, type QueueRow } from '../lib/queue'
import type { Queue } from './useQueue'
import { pressRow } from '@/shared/ui/press'

function PortalTab({ label, rows, on, onPick }: { label: string; rows: QueueRow[]; on: boolean; onPick: () => void }) {
  const lateN = rows.filter(isLate).length
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={on}
      style={{
        cursor: 'pointer',
        padding: '8px 14px',
        borderRadius: 8,
        border: `1px solid ${on ? C.blue : C.border}`,
        background: on ? `${C.blue}1f` : C.surface,
        color: on ? C.text : C.sec,
        fontFamily: mono,
        fontSize: 12,
        letterSpacing: '0.03em',
        display: 'inline-flex',
        gap: 8,
        alignItems: 'center',
      }}
    >
      {label}
      <span style={{ color: C.blue }}>{rows.filter(isOpen).length}</span>
      {lateN > 0 && <span style={{ color: C.red }}>{lateN} LATE</span>}
    </button>
  )
}

export function PortalTabs({ m }: { m: Queue }) {
  if (m.loading || !m.depts.length) return null
  return (
    <div role="tablist" aria-label="Portals" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
      {m.depts.length > 1 && (
        <PortalTab label="ALL MY DEPARTMENTS" rows={m.rows} on={m.tab === ALL} onPick={() => m.pick(ALL)} />
      )}
      {m.depts.map(d => (
        <PortalTab
          key={d.id}
          label={d.name.toUpperCase()}
          rows={m.rows.filter(x => x.department_id === d.id)}
          on={m.tab === d.id}
          onPick={() => m.pick(d.id)}
        />
      ))}
    </div>
  )
}

export function QueueFigures({ m }: { m: Queue }) {
  const s = m.figures
  const kpis = [
    { l: 'OPEN', v: s.open, c: C.blue },
    { l: 'IN PROGRESS', v: s.inProgress, c: C.indigo },
    { l: 'OVERDUE', v: s.overdue, c: C.red },
    { l: 'DUE IN 7 DAYS', v: s.dueSoon, c: C.amber },
    { l: 'COMPLETED · 30 DAYS', v: s.done30, c: C.green },
    { l: 'SHIPMENTS IN PROGRESS', v: s.shipments, c: C.purple },
  ]

  return (
    <div
      className="byk-kpi"
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))',
        gap: 12,
        marginBottom: 16,
      }}
    >
      {kpis.map(k => (
        <div
          key={k.l}
          style={{
            background: C.surface,
            border: `1px solid ${C.border}`,
            borderTop: `2px solid ${k.c}`,
            borderRadius: 10,
            padding: '14px 18px',
          }}
        >
          <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em', marginBottom: 6 }}>
            {k.l}
          </div>
          <div style={{ fontFamily: orb, fontWeight: 900, fontSize: 24, color: k.v ? k.c : C.faint }}>
            {m.loading ? '…' : k.v}
          </div>
        </div>
      ))}
    </div>
  )
}

export function QueueBreakdown({ m }: { m: Queue }) {
  if (m.loading || !m.breakdown.length) return null
  const all = m.tab === ALL
  return (
    <Panel title={all ? 'BY DEPARTMENT' : 'BY PROCESS'} style={{ marginBottom: 16 }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <Th>{all ? 'DEPARTMENT' : 'PROCESS'}</Th>
            <Th>OPEN</Th>
            <Th>IN PROGRESS</Th>
            <Th>OVERDUE</Th>
            <Th>DUE IN 7 DAYS</Th>
            <Th>COMPLETED · 30 DAYS</Th>
            <Th>SHIPMENTS</Th>
          </tr>
        </thead>
        <tbody>
          {m.breakdown.map(b => (
            <tr
              key={b.id}
              {...pressRow(all ? () => m.pick(b.id) : undefined)}
              style={{ cursor: all ? 'pointer' : undefined }}
            >
              <Td style={{ color: C.text, fontWeight: 600 }}>
                {b.name}
                {all && (
                  <span style={{ fontFamily: mono, fontSize: 12, color: C.blue, marginInlineStart: 8 }}>
                    OPEN PORTAL →
                  </span>
                )}
              </Td>
              <Td>{b.s.open}</Td>
              <Td>{b.s.inProgress}</Td>
              <Td style={{ color: b.s.overdue ? C.red : undefined }}>{b.s.overdue}</Td>
              <Td style={{ color: b.s.dueSoon ? C.amber : undefined }}>{b.s.dueSoon}</Td>
              <Td>{b.s.done30}</Td>
              <Td>{b.s.shipments}</Td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  )
}
