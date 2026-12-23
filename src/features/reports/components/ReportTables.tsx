'use client'
// The reports that are one table: time per step, overdue steps, rates of the providers, results of the tools.
import Link from 'next/link'
import { Badge, C, Td, Th } from '@/shared/ui/kit'
import type { Rep } from '../data/reports'
import { downloadCsv } from '@/shared/lib/download'
import { PARTY, modColor, n } from '../lib/format'
import TableCard from './TableCard'

export function Steps({ rep }: { rep: Rep }) {
  const rows = rep.steps
  return (
    <TableCard
      id="steps"
      title="TIME PER STEP AGAINST ITS SLA"
      onDownload={() => downloadCsv('step-performance', rows)}
      rows={rows}
      empty="NO STEPS IN THIS PERIOD"
    >
      <thead>
        <tr>
          <Th>TYPE</Th>
          <Th>PHASE</Th>
          <Th>STEP</Th>
          <Th>WHO</Th>
          <Th>SLA (H)</Th>
          <Th>AVG (H)</Th>
          <Th>DONE</Th>
          <Th>OPEN</Th>
          <Th>SKIPPED</Th>
          <Th>LATE</Th>
          <Th>OVERDUE NOW</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => {
          const slow = r.sla_hours !== null && r.avg_hours !== null && r.avg_hours > r.sla_hours
          return (
            <tr key={i}>
              <Td>
                <Badge color={modColor(r.module)}>{r.module}</Badge>
              </Td>
              <Td>{r.phase}</Td>
              <Td style={{ color: C.text }}>{r.step}</Td>
              <Td>{r.party ? PARTY[r.party] || r.party : '—'}</Td>
              <Td>{n(r.sla_hours)}</Td>
              <Td style={{ color: slow ? C.red : undefined }}>
                {n(r.avg_hours)}
                {slow ? ' ▲' : ''}
              </Td>
              <Td>{r.done}</Td>
              <Td>{r.open}</Td>
              <Td>{r.skipped}</Td>
              <Td style={{ color: r.late ? C.red : undefined }}>{r.late}</Td>
              <Td style={{ color: r.overdue_now ? C.red : undefined }}>{r.overdue_now}</Td>
            </tr>
          )
        })}
      </tbody>
    </TableCard>
  )
}

export function Overdue({ rep }: { rep: Rep }) {
  const rows = rep.overdue
  const file = rows.map(({ shipment_id, ...r }) => r)
  return (
    <TableCard
      id="overdue"
      title={`OPEN STEPS PAST THEIR DUE TIME (${rep.overdue_total ?? rows.length})`}
      onDownload={() => downloadCsv('overdue-steps', file)}
      rows={file}
      empty="NOTHING IS OVERDUE"
    >
      <thead>
        <tr>
          <Th>SHIPMENT</Th>
          <Th>TYPE</Th>
          <Th>STEP</Th>
          <Th>WHO</Th>
          <Th>WAS DUE</Th>
          <Th>HOURS LATE</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            <Td>
              <Link
                href={`/shipments/${r.shipment_id}`}
                style={{ color: C.text, textDecoration: 'none', fontWeight: 600 }}
              >
                {r.reference || r.shipment_id.slice(0, 8)}
              </Link>
            </Td>
            <Td>
              <Badge color={modColor(r.module)}>{r.module}</Badge>
            </Td>
            <Td style={{ color: C.text }}>{r.step}</Td>
            <Td>{r.party ? PARTY[r.party] || r.party : '—'}</Td>
            <Td>
              {new Date(r.due_at).toLocaleString('en-GB', {
                timeZone: 'Africa/Cairo',
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </Td>
            <Td style={{ color: C.red, fontWeight: 600 }}>{r.hours_late}</Td>
          </tr>
        ))}
      </tbody>
    </TableCard>
  )
}

export function Forwarders({ rep }: { rep: Rep }) {
  const rows = rep.forwarders
  return (
    <TableCard
      id="forwarders"
      title="QUOTATIONS BY SERVICE PROVIDER"
      onDownload={() => downloadCsv('forwarders-rates', rows)}
      rows={rows}
      empty="NO QUOTATIONS IN THIS PERIOD"
    >
      <thead>
        <tr>
          <Th>PROVIDER</Th>
          <Th>QUOTES</Th>
          <Th>SHIPMENTS</Th>
          <Th>CHOSEN</Th>
          <Th>WIN RATE</Th>
          <Th>AVG RATE</Th>
          <Th>LOWEST</Th>
          <Th>AVG TRANSIT (D)</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            <Td style={{ color: C.text, fontWeight: 600 }}>{r.lsp}</Td>
            <Td>{r.quotes}</Td>
            <Td>{r.shipments}</Td>
            <Td>{r.selected}</Td>
            <Td>{r.quotes ? `${Math.round((r.selected / r.quotes) * 100)}%` : '—'}</Td>
            <Td>{r.avg_rate === null ? '—' : `${r.avg_rate.toLocaleString()} ${r.currency || ''}`}</Td>
            <Td>{r.min_rate === null ? '—' : `${Number(r.min_rate).toLocaleString()} ${r.currency || ''}`}</Td>
            <Td>{n(r.avg_transit)}</Td>
          </tr>
        ))}
      </tbody>
    </TableCard>
  )
}

export function Tools({ rep }: { rep: Rep }) {
  const rows = rep.tools
  return (
    <TableCard
      id="tools"
      title="SYSTEM TOOL CHECKS"
      onDownload={() => downloadCsv('tool-results', rows)}
      rows={rows}
      empty="NO TOOL HAS BEEN USED ON A SHIPMENT IN THIS PERIOD"
    >
      <thead>
        <tr>
          <Th>TOOL</Th>
          <Th>USED</Th>
          <Th>PASS</Th>
          <Th>FAIL</Th>
          <Th>REVIEW</Th>
          <Th>PASS RATE</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            <Td style={{ color: C.text, fontWeight: 600 }}>
              {r.tool} <code style={{ fontSize: 11, color: C.faint }}>{r.code}</code>
            </Td>
            <Td>{r.runs}</Td>
            <Td style={{ color: C.green }}>{r.pass}</Td>
            <Td style={{ color: r.fail ? C.red : undefined }}>{r.fail}</Td>
            <Td style={{ color: r.review ? C.amber : undefined }}>{r.review}</Td>
            <Td>{r.runs ? `${Math.round((r.pass / r.runs) * 100)}%` : '—'}</Td>
          </tr>
        ))}
      </tbody>
    </TableCard>
  )
}
