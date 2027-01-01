import { Fields } from '@/features/customs/fields'
import { labelIn } from '@/features/industrial/parts'
import { Badge, Btn, C, Empty, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, nowrap, Table, Typed, Value } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useAdjustments'
import { RATE_STATES, type Rate } from '../lib/adjustments'
import { newRate, rateFields } from '../lib/forms'
import { FormWindow } from './parts'

function Steps({ m, r }: { m: Loaded; r: Rate }) {
  if (r.status === 'APPROVED')
    return <ReasonButton busy={m.busy} label="TAKE BACK" run={note => m.rateStep(r.id, 'TAKE_BACK', note)} />
  if (r.status !== 'PROPOSED') return null
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      <Btn small disabled={m.busy} onClick={() => void m.rateStep(r.id, 'APPROVE')}>
        APPROVE
      </Btn>
      <ReasonButton busy={m.busy} label="REFUSE" run={note => m.rateStep(r.id, 'REFUSE', note)} />
    </div>
  )
}

/** The rates that turn what customs asked for into the currency of the books */
export function RatesTab({ m }: { m: Loaded }) {
  const { rates } = m.home
  return (
    <Card
      title="EXCHANGE RATES"
      right={
        <Btn small onClick={() => m.rate.open(newRate(m.home.currency))}>
          + NEW RATE
        </Btn>
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          A settlement in another currency than the books is counted with the rate of the day in the books, or with the
          last one of the 7 days before it. A rate counts only after another person approved it. What waited for it goes
          on at once.
        </Hint>
      </div>
      {!rates.length ? (
        <Empty>No exchange rates yet.</Empty>
      ) : (
        <Table list="book-rates" heads={['DAY', 'RATE', 'SOURCE', 'BY', 'STATUS', '']}>
          {rates.map(r => (
            <tr key={r.id}>
              <Td style={nowrap}>
                <Value>{r.rate_on}</Value>
              </Td>
              <Td style={{ ...nowrap, color: C.text }}>
                <Value>{`1 ${r.from_currency} = ${r.rate} ${r.to_currency}`}</Value>
              </Td>
              <Td>
                <Value>{r.source}</Value>
              </Td>
              <Td>
                <Value>{r.by ?? ''}</Value>
              </Td>
              <Td>
                <Badge color={r.status === 'APPROVED' ? C.green : r.status === 'PROPOSED' ? C.amber : C.red}>
                  {labelIn(RATE_STATES, r.status)}
                </Badge>
                <div style={{ color: C.faint, fontSize: 12 }}>
                  <Typed>{[r.decider, r.decided_why].filter(Boolean).join(' · ')}</Typed>
                </div>
              </Td>
              <Td>
                <Steps m={m} r={r} />
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

export function RateForm({ m }: { m: Loaded }) {
  const f = m.rate.row
  if (!f) return null
  return (
    <FormWindow title="NEW EXCHANGE RATE" busy={m.busy} close={m.rate.close} save={() => m.saveRate(f)}>
      <Fields specs={rateFields} values={f} set={part => m.rate.change(x => ({ ...x, ...part }))} />
    </FormWindow>
  )
}
