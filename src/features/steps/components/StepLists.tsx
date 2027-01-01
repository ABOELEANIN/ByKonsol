import Link from '@/shared/lib/nav'
import { todayIso } from '@/shared/lib/format'
import { momentText } from '@/shared/lib/when'
import { Btn, C, Empty, Td } from '@/shared/ui/kit'
import { Card, nowrap, Table, Value, Word } from '@/shared/ui/register'
import { stepName, stepPage, teamName, urgency, type DoneStep, type OpenStep } from '../lib/steps'

const COLOR = { late: C.red, soon: C.amber }
const colorOf = (r: OpenStep, now: string) => {
  const u = urgency(r.due, now)
  return u ? COLOR[u] : C.sec
}
const whenText = (at: string) =>
  momentText(at, document.documentElement.lang || 'en', { dateStyle: 'medium', timeStyle: 'short' })

type Go = { row: OpenStep | DoneStep; showPermits: () => void }
function Open({ row, showPermits }: Go) {
  const page = stepPage(row)
  if (page)
    return (
      <Link href={page} style={{ color: C.blue, fontSize: 12 }}>
        OPEN
      </Link>
    )
  if (row.of === null) return null
  return (
    <Btn small variant="ghost" onClick={showPermits}>
      OPEN
    </Btn>
  )
}
function What({ row }: { row: OpenStep | DoneStep }) {
  return (
    <Td style={{ color: C.text }}>
      <Word>{stepName(row)}</Word>
      {row.detail && (
        <div style={{ color: C.faint, fontSize: 12 }}>
          <Value>{row.detail}</Value>
        </div>
      )}
    </Td>
  )
}
const keyOf = (r: OpenStep | DoneStep, n: number) => `${r.kind}${r.step}${r.of}${r.ref}${n}`

export function OpenList({ rows, showPermits }: { rows: OpenStep[]; showPermits: () => void }) {
  if (!rows.length) return <Empty>Nothing is open now.</Empty>
  const now = todayIso()
  return (
    <Card title="OPEN STEPS">
      <Table list="open-steps" heads={['LAST DAY', 'STEP', 'TEAM', 'REFERENCE', '']}>
        {rows.map((r, n) => (
          <tr key={keyOf(r, n)}>
            <Td style={{ ...nowrap, color: colorOf(r, now) }}>
              <Value>{r.due ?? '—'}</Value>
            </Td>
            <What row={r} />
            <Td>
              <Word>{teamName(r.team)}</Word>
            </Td>
            <Td>
              <Value>{r.ref}</Value>
            </Td>
            <Td>
              <Open row={r} showPermits={showPermits} />
            </Td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}

export function FinishedList({ rows, showPermits }: { rows: DoneStep[]; showPermits: () => void }) {
  if (!rows.length) return <Empty>Nothing was finished in the last 90 days.</Empty>
  return (
    <Card title="FINISHED">
      <Table list="finished-steps" heads={['DAY', 'STEP', 'TEAM', 'REFERENCE', 'BY', '']}>
        {rows.map((r, n) => (
          <tr key={keyOf(r, n)}>
            <Td style={nowrap}>
              <Value>{whenText(r.at)}</Value>
            </Td>
            <What row={r} />
            <Td>
              <Word>{teamName(r.team)}</Word>
            </Td>
            <Td>
              <Value>{r.ref}</Value>
            </Td>
            <Td>
              <Value>{r.by}</Value>
            </Td>
            <Td>
              <Open row={r} showPermits={showPermits} />
            </Td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}
