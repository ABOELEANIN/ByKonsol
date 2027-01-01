import { Facts } from '@/features/development/parts'
import { todayIso } from '@/shared/lib/format'
import { Btn, C, Empty, Td } from '@/shared/ui/kit'
import { Card, Hint, nowrap, num, Table, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useFiles'
import { isLate, summary, type Listed, say } from '../lib/files'
import { isDeclared, standOf } from '../lib/whole'
import { PURPOSES, ROUTES, STEPS } from '../lib/words'
import { Plain, StateBadge } from './parts'

const HEADS = [
  ...[
    'SHIPMENT',
    'CUSTOMS FILE',
    'FLOW',
    'CUSTOMS ROUTE',
    'STATE',
    'DECLARATIONS',
    'NEXT',
    'DAYS OPEN',
    'ARRIVAL',
    'CUSTOMS OFFICE',
  ],
  ...['TO BE DONE BY', 'WHO FOLLOWS IT', ''],
]
function Row({ f, m }: { f: Listed; m: Loaded }) {
  const late = isLate(f, todayIso())
  return (
    <tr>
      <Td style={{ ...nowrap, color: C.text }}>
        <Value>{f.parts > 1 ? `${f.reference} / ${f.part_no}` : f.reference}</Value>
      </Td>
      <Td style={nowrap}>
        <Value>{f.no ?? '—'}</Value>
      </Td>
      <Plain>{f.flow}</Plain>
      <Td>
        <Word>{say(ROUTES, f.route)}</Word>
        {f.purpose && <Hint>{say(PURPOSES, f.purpose)}</Hint>}
      </Td>
      <Td>
        <StateBadge of={f.state} />
        {f.holds > 0 && (
          <div style={{ color: C.red, fontSize: 12 }}>
            <Word>Held by an authority</Word>
          </div>
        )}
      </Td>
      <Td>
        <Word>{standOf({ ...f, n: f.declared, done: isDeclared(f) })}</Word>
        {f.unplaced > 0 && (
          <div style={{ color: C.amber, fontSize: 12 }}>
            <Word>A declaration has no part yet</Word>
          </div>
        )}
      </Td>
      <Td>
        <Word>{say(STEPS, f.state === 'CLOSED' ? null : f.next)}</Word>
      </Td>
      <Td style={num}>
        <Value>{f.days}</Value>
      </Td>
      <Td style={nowrap}>
        <Value>{f.eta ?? '—'}</Value>
      </Td>
      <Plain>{f.office}</Plain>
      <Td style={{ ...nowrap, color: late ? C.red : undefined }}>
        <Value>{f.due_on ?? '—'}</Value>
      </Td>
      <Plain>{f.owner}</Plain>
      <Td>
        <Btn small disabled={m.busy} onClick={() => void m.open(f.id)}>
          OPEN
        </Btn>
      </Td>
    </tr>
  )
}

/** The work queue: every customs file, the open ones first */
export function FilesList({ m }: { m: Loaded }) {
  const { files } = m.home
  const s = summary(files, todayIso())
  return (
    <Card title="CUSTOMS FILES">
      <div style={{ padding: '0 14px 10px' }}>
        <Facts
          facts={[
            ['Open files', String(s.open)],
            ['Before the declaration', String(s.before)],
            ['At customs', String(s.atCustoms)],
            ['Held by an authority', String(s.held)],
            ['Past their day', String(s.late)],
          ]}
        />
      </div>
      {files.length ? (
        <Table list="customs-files" heads={HEADS}>
          {files.map(f => (
            <Row key={f.id} f={f} m={m} />
          ))}
        </Table>
      ) : (
        <Empty>
          No customs files yet. A file opens by itself when STEP 4 of FIN ends, or when the goods of FOU are ready to be
          cleared for export; it is never opened without a shipment.
        </Empty>
      )}
    </Card>
  )
}
