import { labelIn, Named } from '@/features/industrial/parts'
import { ALL_REGIMES, Money } from '@/features/obligations/parts'
import { Btn, C, Empty, Td } from '@/shared/ui/kit'
import { Card, Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useAdjustments'
import { CAUSES, type Adjustment } from '../lib/adjustments'
import { newAdjustment } from '../lib/forms'
import { totals, wholeOf } from '../lib/sums'
import { State } from './parts'

function Row({ m, a }: { m: Loaded; a: Adjustment }) {
  const t = totals(a)
  return (
    <tr style={{ opacity: a.status === 'WITHDRAWN' ? 0.6 : 1 }}>
      <Named code={a.adjustment_no} below={a.settlement?.settlement_no ?? a.reference} />
      <Td style={nowrap}>
        <Value>
          {a.declaration_no ?? '—'} / {a.line_no}
        </Value>
        <div style={{ color: C.faint, fontSize: 12 }}>
          <Word>{labelIn(ALL_REGIMES, a.regime)}</Word>
        </div>
      </Td>
      <Td>
        <Word>{labelIn(CAUSES, a.cause)}</Word>
      </Td>
      <Td style={nowrap}>
        <Value>{a.booked_on}</Value>
      </Td>
      <Money n={wholeOf(a)} />
      <Money n={t.before} />
      <Money n={t.change} />
      <Money n={t.after} />
      <Td>
        <Value>{a.currency}</Value>
      </Td>
      <Td>
        <State of={a.status} />
        {a.to_me && a.status === 'APPROVED' && (
          <div style={{ color: C.amber, fontSize: 12, marginTop: 4 }}>Waits for you</div>
        )}
      </Td>
      <Td>
        <Btn small variant="ghost" onClick={() => m.show(a.id)}>
          SHOW
        </Btn>
      </Td>
    </tr>
  )
}

/** Every adjustment: one import line each, with the cost of its lots before and after */
export function AdjustmentsList({ m }: { m: Loaded }) {
  const { adjustments } = m.home
  return (
    <Card
      title="ADJUSTMENTS"
      right={
        <Btn small onClick={() => m.form.open(newAdjustment())}>
          + NEW ADJUSTMENT
        </Btn>
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          The first landed cost of a lot is kept as it was. What customs settles later is added here, and only the
          amounts that Finance counts as cost of goods change the cost of the lot.
        </Hint>
      </div>
      {!adjustments.length ? (
        <Empty>No adjustments yet.</Empty>
      ) : (
        <Table
          list="cost-adjustments"
          heads={[
            ...['NUMBER', 'DECLARATION', 'CAUSE', 'DAY IN THE BOOKS', 'ALL AMOUNTS', 'LANDED COST BEFORE'],
            ...['CHANGE', 'LANDED COST AFTER', 'CURRENCY', 'STATUS', ''],
          ]}
        >
          {adjustments.map(a => (
            <Row key={a.id} m={m} a={a} />
          ))}
        </Table>
      )}
    </Card>
  )
}
