import { useState } from 'react'
import { todayIso } from '@/shared/lib/format'
import { Badge, Btn, C, Select, Td } from '@/shared/ui/kit'
import { Card, num, Table, Value, Word } from '@/shared/ui/register'
import { billForm } from '../lib/bills'
import type { Landed } from '../hooks/useLanded'
import { basisName } from '@/shared/lib/priceScope'
import { labelIn, money, qty, STAGES, type Offer } from '../lib/landed'

const PLANNED = STAGES.filter(s => s.value !== 'ACTUAL')

function Row({ m, on, o, stage }: { m: Landed; on: boolean; o: Offer; stage: string }) {
  const same = o.booked !== null && o.booked === o.amount && o.booked_stage === stage
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Value>{o.charge_code}</Value>
      </Td>
      <Td>
        <Value>{o.contract}</Value>
      </Td>
      <Td>
        <Value>{qty(o.price)}</Value> · <Word>{basisName(o.basis)}</Word>
      </Td>
      <Td style={num}>
        <Value>{qty(o.units)}</Value>
      </Td>
      <Td style={{ ...num, color: C.text }}>
        {o.amount === null ? (
          <Badge color={C.orange}>A part is missing</Badge>
        ) : (
          <Value>
            {money(o.amount)} {o.currency}
          </Value>
        )}
        {o.running && <div style={{ color: C.faint, fontSize: 12 }}>Still running</div>}
      </Td>
      <Td>
        {o.booked !== null && (
          <>
            <Value>{money(o.booked)}</Value> · <Word>{labelIn(STAGES, o.booked_stage)}</Word>
          </>
        )}
      </Td>
      <Td>
        <div style={{ display: 'flex', gap: 6 }}>
          <Btn small disabled={!on || m.busy || !o.amount || same} onClick={() => m.takePrice(o.price_id, stage)}>
            {o.booked === null ? 'ADD AS COST' : 'UPDATE COST'}
          </Btn>
          <Btn
            small
            variant="ghost"
            disabled={!on}
            onClick={() => m.bills.bill.open(billForm(o, m.file.key, todayIso()))}
          >
            ENTER BILL
          </Btn>
        </div>
      </Td>
    </tr>
  )
}

/** What the contracts of this time ask for the consignment */
export function Offers({ m, on, offers }: { m: Landed; on: boolean; offers: Offer[] }) {
  const [stage, setStage] = useState('ESTIMATE')
  if (!offers.length) return null
  return (
    <Card
      title="PRICES OF CONTRACTS"
      right={
        <div style={{ minWidth: 200 }}>
          <Select value={stage} onChange={setStage} options={PLANNED} />
        </div>
      }
    >
      <Table heads={['KIND OF COST', 'CONTRACT', 'PRICE', 'QUANTITY', 'AMOUNT', 'ENTERED COSTS', '']}>
        {offers.map(o => (
          <Row key={o.price_id} m={m} on={on} o={o} stage={stage} />
        ))}
      </Table>
    </Card>
  )
}
