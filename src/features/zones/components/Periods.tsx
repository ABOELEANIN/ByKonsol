import { Badge, Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { Card, grid, Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import type { NewPeriod, Zones } from '../hooks/useZones'
import { labelIn, nextStart, REGIMES, regimesOf, type Home, type Period } from '../lib/zones'
import { FormWindow } from './parts'

/** The periods of each regime, the newest first */
export function Periods({ m, home }: { m: Zones; home: Home }) {
  const start = () =>
    m.newPeriod.open({
      ...{ regime: m.zone, first_day: nextStart(home.periods, m.zone) },
      ...{ last_day: '', note: '' },
    })
  return (
    <Card
      title="PERIODS"
      right={
        <Btn small onClick={start}>
          + NEW PERIOD
        </Btn>
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Count what is on the shelf on the last day, enter it, and let another person close the period. After that
          nothing can be dated in it any more. A difference changes no balance: goods leave custody only with their
          paper.
        </Hint>
      </div>
      {home.periods.length === 0 ? (
        <Empty>No periods yet.</Empty>
      ) : (
        <Table list="zone-periods" heads={['REGIME', 'PERIOD', 'STATUS', 'COUNTED BY', 'CLOSED BY', 'REFERENCE', '']}>
          {home.periods.map(p => (
            <tr key={p.id}>
              <Td style={{ color: C.text }}>
                <Word>{labelIn(REGIMES, p.regime)}</Word>
              </Td>
              <Td style={nowrap}>
                <Value>
                  {p.first_day} – {p.last_day}
                </Value>
              </Td>
              <Td>
                <Badge color={p.status === 'CLOSED' ? C.green : C.amber}>{p.status}</Badge>
              </Td>
              <Td>
                <Value>{p.prepared_by || '—'}</Value>
              </Td>
              <Td>
                <Value>{p.closed_by ? `${p.closed_by} · ${p.closed_at}` : '—'}</Value>
              </Td>
              <Td>
                <Value>{p.reference || '—'}</Value>
              </Td>
              <Td>
                <Btn small variant="ghost" onClick={() => m.period.open(p)}>
                  {p.status === 'OPEN' ? 'COUNT' : 'SHOW'}
                </Btn>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

export function NewPeriodWindow({ m, periods }: { m: Zones; periods: Period[] }) {
  const { row: f, change, close } = m.newPeriod
  if (!f) return null
  const set = (part: Partial<NewPeriod>) => change(x => ({ ...x, ...part }))
  const next = nextStart(periods, f.regime)
  return (
    <FormWindow title="NEW PERIOD" busy={m.busy} close={close} save={() => m.addPeriod(f)}>
      <div style={grid}>
        <Field label="REGIME">
          <Select
            value={f.regime}
            onChange={regime => set({ regime, first_day: nextStart(periods, regime) })}
            options={regimesOf(m.zone)}
          />
        </Field>
        <Field label="FIRST DAY" required>
          <Input type="date" value={f.first_day} disabled={!!next} onChange={e => set({ first_day: e.target.value })} />
        </Field>
        <Field label="LAST DAY" required>
          <Input type="date" value={f.last_day} onChange={e => set({ last_day: e.target.value })} />
        </Field>
        <Field label="NOTE">
          <Input value={f.note} maxLength={2000} onChange={e => set({ note: e.target.value })} />
        </Field>
      </div>
    </FormWindow>
  )
}
