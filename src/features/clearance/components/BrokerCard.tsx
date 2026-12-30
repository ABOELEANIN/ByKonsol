import { JOB_STEPS } from '@/features/providers'
import { Badge, Btn, C, Td } from '@/shared/ui/kit'
import { Card, Hint, Table, Value, Word } from '@/shared/ui/register'
import type { Opened } from '../hooks/useFiles'
import { reportOf, say, type Report } from '../lib/files'
import { Plain } from './parts'

function ReportRow({ m, r }: { m: Opened; r: Report }) {
  const { counts, written, form } = reportOf(r, m.file)
  return (
    <tr>
      <Plain>{r.on}</Plain>
      <Td style={{ color: C.text }}>
        <Word>{say(JOB_STEPS, r.code)}</Word>
      </Td>
      <Plain>{r.reference}</Plain>
      <Plain>{r.note}</Plain>
      <Td>
        <Value>{`${r.broker} · ${r.job}`}</Value>
      </Td>
      <Td>
        {counts && (
          <Badge color={written ? C.green : C.amber}>{written ? 'Written down' : 'Not written down yet'}</Badge>
        )}
      </Td>
      <Td>
        {form && (
          <Btn small disabled={m.busy || !m.home.may_prepare} onClick={() => m.fact.open(form)}>
            CHECK AND WRITE DOWN
          </Btn>
        )}
      </Td>
    </tr>
  )
}

/** What the customs broker reported in its portal, beside what this organization wrote down (docs/adr/0079) */
export function BrokerCard({ m }: { m: Opened }) {
  const { reports, file } = m.file
  if (!reports.length) return null
  const parts = m.home.files.find(f => f.id === file.id)?.parts ?? 1
  return (
    <Card title="REPORTED BY THE CUSTOMS BROKER">
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          This is the word of the broker and changes nothing in this file. Check a line against its paper before you
          write it down.
        </Hint>
        {parts > 1 && <Hint>The broker reports on the whole shipment, not on one part of it.</Hint>}
      </div>
      <Table heads={['DAY', 'WHAT THE BROKER REPORTED', 'NUMBER', 'NOTE', 'BROKER', 'IN THIS FILE', '']}>
        {reports.map(r => (
          <ReportRow key={r.id} m={m} r={r} />
        ))}
      </Table>
    </Card>
  )
}
