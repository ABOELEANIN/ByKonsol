'use client'
// Report "Shipment register": every shipment in the period.
import Link from '@/shared/lib/nav'
import { useT } from '@/infra/i18n/client'
import { Badge, Btn, C, Input, Td, Th } from '@/shared/ui/kit'
import type { Rep, ReportArgs } from '../data/reports'
import { useRegister } from '../hooks/useRegister'
import { STATUS_COLOR, fmtDate, modColor, n } from '../lib/format'
import TableCard from './TableCard'

export default function ShipmentRegister({ rep, args }: { rep: Rep; args: ReportArgs }) {
  const t = useT()
  const { q, setQ, rows, total, busy, err, more, download } = useRegister(rep, args)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ maxWidth: 320 }}>
        <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Search reference, port or status" />
      </div>
      {err && (
        <div role="alert" style={{ color: C.red, fontSize: 14 }}>
          {err}
        </div>
      )}
      <TableCard
        id="register"
        title={`SHIPMENTS (${total})`}
        rows={rows}
        onDownload={download}
        busy={busy}
        empty="NO SHIPMENTS IN THIS PERIOD"
      >
        <thead>
          <tr>
            <Th>REFERENCE</Th>
            <Th>TYPE</Th>
            <Th>STATUS</Th>
            <Th>ROUTE</Th>
            <Th>INCOTERM</Th>
            <Th>STARTED</Th>
            <Th>COMPLETED</Th>
            <Th>DAYS</Th>
            <Th>PROGRESS</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map(s => (
            <tr key={s.id}>
              <Td>
                <Link href={`/shipments/${s.id}`} style={{ color: C.text, textDecoration: 'none', fontWeight: 600 }}>
                  {s.reference || s.id.slice(0, 8)}
                </Link>
                {s.is_test && (
                  <span style={{ marginInlineStart: 6 }}>
                    <Badge color={C.amber}>TEST</Badge>
                  </span>
                )}
              </Td>
              <Td>
                <Badge color={modColor(s.module)}>{s.module}</Badge>
              </Td>
              <Td>
                <Badge color={STATUS_COLOR[s.status] || C.sec}>{s.status.replace('_', ' ')}</Badge>
              </Td>
              <Td>{[s.pol, s.pod].filter(Boolean).join(' → ') || '—'}</Td>
              <Td>{s.incoterm || '—'}</Td>
              <Td>{fmtDate(s.created_at)}</Td>
              <Td>{fmtDate(s.completed_at)}</Td>
              <Td>{n(s.days)}</Td>
              <Td>
                <div
                  title={`${s.steps_done} of ${s.steps_total} steps done`}
                  style={{ display: 'flex', alignItems: 'center', gap: 8 }}
                >
                  <div style={{ width: 80, height: 6, background: C.bg, borderRadius: 3 }}>
                    <div
                      style={{
                        width: `${s.steps_total ? (s.steps_done / s.steps_total) * 100 : 0}%`,
                        height: '100%',
                        background: C.green,
                        borderRadius: 3,
                      }}
                    />
                  </div>
                  <span style={{ fontSize: 12 }}>
                    {s.steps_done}/{s.steps_total}
                  </span>
                </div>
              </Td>
            </tr>
          ))}
        </tbody>
      </TableCard>
      {rows.length < total && (
        <div>
          <Btn onClick={more} disabled={busy}>
            {busy ? t('Loading…') : t('Load more')}
          </Btn>
        </div>
      )}
    </div>
  )
}
