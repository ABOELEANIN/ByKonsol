import { labelIn } from '@/features/industrial/parts'
import { Btn, C, Empty, Td, Badge } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, nowrap, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useYearly'
import { editPeriod, editYear, newPeriod, newYear } from '../lib/forms'
import { EVENTS, PERIODS, type Period, type Year } from '../lib/yearly'
import { YearChoice } from './parts'

const Status = ({ closed }: { closed: boolean }) =>
  closed ? <Badge color={C.green}>Closed</Badge> : <Badge color={C.amber}>Open</Badge>

function Years({ m }: { m: Loaded }) {
  const { years } = m.home
  return (
    <Card
      title="FISCAL YEARS"
      right={
        <Btn small onClick={() => m.year.open(newYear(years))}>
          + NEW FISCAL YEAR
        </Btn>
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Choose the first and the last day of your own fiscal year. Its months are made for you. Lots and declarations
          keep their own day: a report in a later year still finds them.
        </Hint>
      </div>
      {!years.length ? (
        <Empty>No fiscal years yet.</Empty>
      ) : (
        <Table
          list="fiscal-years"
          heads={['YEAR', 'FIRST DAY', 'LAST DAY', 'BOOKS CLOSE BY', 'RESPONSIBLE PERSON', 'NOTE', 'STATUS', '']}
        >
          {years.map(y => (
            <tr key={y.id}>
              <Td style={{ color: C.text }}>
                <Value>{y.code}</Value>
              </Td>
              <Td style={nowrap}>
                <Value>{y.starts_on}</Value>
              </Td>
              <Td style={nowrap}>
                <Value>{y.ends_on}</Value>
              </Td>
              <Td style={nowrap}>
                <Value>{y.close_by ?? ''}</Value>
              </Td>
              <Td>
                <Value>{y.person ?? ''}</Value>
              </Td>
              <Td>
                <Typed>{y.note ?? ''}</Typed>
              </Td>
              <Td>
                <Status closed={y.status === 'CLOSED'} />
              </Td>
              <Td>
                {y.status === 'OPEN' && (
                  <Btn small variant="ghost" onClick={() => m.year.open(editYear(y))}>
                    CHANGE
                  </Btn>
                )}
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

function PeriodRow({ m, y, p }: { m: Loaded; y: Year; p: Period }) {
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Word>{labelIn(PERIODS, p.kind)}</Word>
      </Td>
      <Td style={nowrap}>
        <Value>{p.starts_on}</Value>
      </Td>
      <Td style={nowrap}>
        <Value>{p.ends_on}</Value>
      </Td>
      <Td style={nowrap}>
        <Value>{p.close_by ?? ''}</Value>
      </Td>
      <Td>
        <Status closed={!!p.locked_on} />
        <div style={{ color: C.faint, fontSize: 12 }}>
          <Value>{[p.locked_on, p.by].filter(Boolean).join(' · ')}</Value>
        </div>
      </Td>
      <Td>
        {y.status === 'OPEN' && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {p.locked_on ? (
              <ReasonButton busy={m.busy} label="REOPEN" run={note => m.lock(p.id, false, note)} />
            ) : (
              <>
                <Btn small variant="ghost" onClick={() => m.period.open(editPeriod(y, p))}>
                  CLOSE BY
                </Btn>
                <Btn small disabled={m.busy} onClick={() => void m.lock(p.id, true)}>
                  CLOSE
                </Btn>
              </>
            )}
          </div>
        )}
      </Td>
    </tr>
  )
}

function Happened({ y }: { y: Year }) {
  if (!y.events.length) return null
  return (
    <>
      <div style={{ height: 14 }} />
      <Card title="WHAT HAPPENED">
        <Table heads={['DAY', 'WHAT', 'PERIOD', 'REASON', 'BY']}>
          {y.events.map(e => (
            <tr key={e.id}>
              <Td style={nowrap}>
                <Value>{e.day}</Value>
              </Td>
              <Td style={{ color: C.text }}>
                <Word>{labelIn(EVENTS, e.what)}</Word>
              </Td>
              <Td>
                {e.kind && <Word>{labelIn(PERIODS, e.kind)}</Word>} <Value>{e.starts_on ?? ''}</Value>
              </Td>
              <Td>
                <Typed>{e.note ?? ''}</Typed>
              </Td>
              <Td>
                <Value>{e.by ?? ''}</Value>
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  )
}

/** The fiscal years, the periods of the chosen one, and who closed or reopened what */
export function YearsTab({ m }: { m: Loaded }) {
  const y = m.at
  return (
    <>
      <Years m={m} />
      {y && (
        <>
          <div style={{ height: 14 }} />
          <Card
            title="PERIODS"
            right={
              y.status === 'OPEN' && (
                <Btn small onClick={() => m.period.open(newPeriod(y))}>
                  + NEW PERIOD
                </Btn>
              )
            }
          >
            <YearChoice m={m} />
            <div style={{ padding: '0 14px 10px' }}>
              <Hint>
                In a closed period no production and no material movement can be written down. Who reopens it says why.
              </Hint>
            </div>
            <Table heads={['KIND OF PERIOD', 'FIRST DAY', 'LAST DAY', 'CLOSE BY', 'STATUS', '']}>
              {y.periods.map(p => (
                <PeriodRow key={p.id} m={m} y={y} p={p} />
              ))}
            </Table>
          </Card>
          <Happened y={y} />
        </>
      )}
    </>
  )
}
