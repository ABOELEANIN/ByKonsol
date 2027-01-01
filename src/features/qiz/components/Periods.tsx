import { Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { Card, grid, Hint, nowrap, num, Table, Value } from '@/shared/ui/register'
import type { QizPage } from '../hooks/useQiz'
import { atRisk, labelIn, METHODS, periodForm, quarterEnd, STATES, type Home, type PeriodForm } from '../lib/qiz'
import { FormWindow, State } from './parts'

/** The periods of every factory, the newest first, each with its result as it stands */
export function Periods({ m, home }: { m: QizPage; home: Home }) {
  return (
    <Card
      title="PERIODS OF QUALIFIED ZONES"
      right={
        <Btn small disabled={!home.on || !home.facilities.length} onClick={() => m.period.open(periodForm(home))}>
          + NEW PERIOD
        </Btn>
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          A period compares what was exported with the content that was bought or worked in. Each rule is worked out by
          itself. How long a period is comes from the zone: enter its first and last day.
        </Hint>
      </div>
      {home.periods.length === 0 ? (
        <Empty>No periods yet. Add a factory first.</Empty>
      ) : (
        <Table list="qualified-periods" heads={['FACTORY', 'PERIOD', 'STATUS', 'EXPORTS', 'RESULT', '']}>
          {home.periods.map(p => (
            <tr key={p.id}>
              <Td style={{ color: C.text }}>
                <Value>{p.facility}</Value>
              </Td>
              <Td style={nowrap}>
                <Value>
                  {p.first_day} – {p.last_day}
                </Value>
                {atRisk(p) && p.days_left >= 0 && (
                  <div style={{ color: C.red, fontSize: 12 }}>{`${p.days_left} days left to correct it`}</div>
                )}
              </Td>
              <Td>{p.status === 'OPEN' ? 'Open' : 'Closed'}</Td>
              <Td style={num}>
                <Value>
                  {p.result.exports.toLocaleString('en-US')} {p.currency}
                </Value>
              </Td>
              <Td>
                <State state={p.result.state} label={labelIn(STATES, p.result.state)} />
              </Td>
              <Td>
                <Btn small variant="ghost" onClick={() => m.show(p.id)}>
                  SHOW
                </Btn>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

export function PeriodWindow({ m, home }: { m: QizPage; home: Home }) {
  const { row: f, change, close } = m.period
  if (!f) return null
  const set = (part: Partial<PeriodForm>) => change(x => ({ ...x, ...part }))
  return (
    <FormWindow title={f.id ? 'EDIT PERIOD' : 'NEW PERIOD'} busy={m.busy} close={close} save={() => m.savePeriod(f)}>
      <div style={grid}>
        <Field label="FACTORY" required>
          <Select
            value={f.facility_id}
            disabled={!!f.id}
            onChange={id => change(() => periodForm(home, id))}
            options={home.facilities.map(x => ({ value: x.id, label: x.name }))}
          />
        </Field>
        <Field label="FIRST DAY" required>
          <Input
            type="date"
            value={f.first_day}
            onChange={e => {
              const first_day = e.target.value
              set({ first_day, last_day: f.last_day || quarterEnd(first_day) })
            }}
          />
        </Field>
        <Field label="LAST DAY" required>
          <Input type="date" value={f.last_day} onChange={e => set({ last_day: e.target.value })} />
        </Field>
        <Field label="CURRENCY" required>
          <Input value={f.currency} maxLength={3} onChange={e => set({ currency: e.target.value.toUpperCase() })} />
        </Field>
        <Field label="HOW IT IS WORKED OUT" required>
          <Select value={f.method} onChange={method => set({ method })} options={METHODS} />
        </Field>
        {f.method === 'PRODUCTION_COST' && (
          <>
            <Field label="COST OF PRODUCTION, WITHOUT PROFIT">
              <Input
                type="number"
                step="any"
                value={f.production_cost}
                onChange={e => set({ production_cost: e.target.value })}
              />
            </Field>
            <Field label="PAPER THAT SHOWS THE COST" required={!!f.production_cost}>
              <Input
                value={f.production_cost_ref}
                maxLength={200}
                onChange={e => set({ production_cost_ref: e.target.value })}
              />
            </Field>
          </>
        )}
        <Field label="NOTE">
          <Input value={f.note} maxLength={2000} onChange={e => set({ note: e.target.value })} />
        </Field>
      </div>
      <Hint>
        The protocol counts per organization and per calendar quarter. The evidence is due 15 days after its end.
      </Hint>
    </FormWindow>
  )
}
