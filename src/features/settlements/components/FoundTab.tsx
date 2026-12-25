import { useState } from 'react'
import { labelIn, Named, qty } from '@/features/industrial/parts'
import { ALL_REGIMES, Money } from '@/features/obligations/parts'
import { Badge, Btn, C, Empty, Td } from '@/shared/ui/kit'
import { Card, Hint, nowrap, Table, Tick, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useSettlements'
import { DIFFERENCES, STATES, type Found } from '../lib/settlements'

const COLOR = { OPEN: C.red, IN_WORK: C.amber, DONE: C.green, GONE: C.faint }
export const FoundState = ({ f }: { f: Found }) => <Badge color={COLOR[f.state]}>{labelIn(STATES, f.state)}</Badge>

function Row({ m, f }: { m: Loaded; f: Found }) {
  return (
    <tr>
      <Named code={f.exposure_no} below={labelIn(DIFFERENCES, f.kind)} />
      <Td>
        <FoundState f={f} />
      </Td>
      <Td style={nowrap}>
        <Value>{f.declaration_no ? `${f.declaration_no} / ${f.line_no}` : '—'}</Value>
      </Td>
      <Td>
        <Word>{labelIn(ALL_REGIMES, f.regime)}</Word>
      </Td>
      <Named code={f.product} below={[f.material, f.lot_no].filter(Boolean).join(' · ')} />
      <Td style={nowrap}>
        <Value>
          {qty(f.qty)} {f.uom}
        </Value>
      </Td>
      <Money n={f.duty} />
      <Money n={f.vat} />
      <Money n={f.left_duty} />
      <Td>
        <Value>{f.currency}</Value>
      </Td>
      <Td>
        <Btn small variant={f.state === 'OPEN' ? 'solid' : 'ghost'} onClick={() => m.see(f.id)}>
          OPEN
        </Btn>
      </Td>
    </tr>
  )
}

/** The ledger of differences: every one that a yearly report found, and whether it is settled, answered or open */
export function FoundTab({ m }: { m: Loaded }) {
  const [all, setAll] = useState(false)
  const { found } = m.home
  const rows = all ? found : found.filter(f => f.state === 'OPEN' || f.state === 'IN_WORK')
  return (
    <Card title="FOUND BY THE YEARLY REPORT">
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Each import line is counted for itself: what was saved on one takes nothing off another. A difference ends
          with a settlement that customs closed, or with a decision of the authority that a second person approved.
          Until then its fiscal year cannot be closed.
        </Hint>
        <Tick on={all} set={setAll}>
          Show settled and answered ones too
        </Tick>
      </div>
      {!rows.length ? (
        <Empty>Nothing waits here. Prepare the yearly report on the page YEARLY RECONCILIATION.</Empty>
      ) : (
        <Table
          list="differences"
          heads={[
            ...['DIFFERENCE', 'STATUS', 'DECLARATION', 'REGIME', 'GOODS', 'QUANTITY', 'DUTY', 'VAT'],
            ...['DUTY WITHOUT AN ANSWER', 'CURRENCY', ''],
          ]}
        >
          {rows.map(f => (
            <Row key={f.id} m={m} f={f} />
          ))}
        </Table>
      )}
    </Card>
  )
}
