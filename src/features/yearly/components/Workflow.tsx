import { todayIso } from '@/shared/lib/format'
import { Badge, Btn, C, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, Table, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useYearly'
import { newStep } from '../lib/forms'
import { workflow, type Done } from '../lib/workflow'
import type { Year } from '../lib/yearly'

const State = ({ done }: { done: Done }) => {
  if (done === 'YES') return <Badge color={C.green}>Done</Badge>
  return done === 'PARTLY' ? <Badge color={C.amber}>Partly done</Badge> : <Badge color={C.faint}>Not done</Badge>
}

/** Every step from the first day of the year to its closing. Reviewed, sent, assessed, paid and closed stay apart. */
export function Workflow({ m, y }: { m: Loaded; y: Year }) {
  const report = y.reports.find(r => r.status === 'CURRENT')
  const open = y.status === 'OPEN' && report
  return (
    <Card title="STEPS OF THE YEAR">
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Each step is found where it really happened. The person who prepared the report does not approve it, and no
          step counts because a later one was done.
        </Hint>
      </div>
      <Table heads={['NO.', 'STEP', 'STATUS', 'DAY, PAPER AND PERSON', '']}>
        {workflow(y, todayIso()).map(({ nr, label, done, by, step }) => (
          <tr key={nr}>
            <Td>
              <Value>{nr}</Value>
            </Td>
            <Td style={{ color: C.text }}>
              <Word>{label}</Word>
            </Td>
            <Td>
              <State done={done} />
            </Td>
            <Td>
              <Value>{by ?? ''}</Value>
            </Td>
            <Td>
              {open && step && done === 'NO' && (
                <Btn small variant="ghost" onClick={() => m.step.open(newStep(report.id, step))}>
                  WRITE DOWN
                </Btn>
              )}
              {open && step && done === 'YES' && (
                <ReasonButton busy={m.busy} label="UNDO" run={note => m.undoStep(report.id, step, note)} />
              )}
            </Td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}
