import type { ReactNode } from 'react'
import { downloadCsv } from '@/shared/lib/download'
import { todayIso } from '@/shared/lib/format'
import { Badge, Btn, C, Empty, Td } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, nowrap, num, Table, Value, Word } from '@/shared/ui/register'
import type { Landed } from '../hooks/useLanded'
import { Offers } from './Offers'
import {
  CHARGE_SOURCE,
  chargeForm,
  costRows,
  DUTY,
  kindsIn,
  labelIn,
  MISSING,
  money,
  packingForm,
  qty,
  STAGES,
  totalOf,
  TREATMENTS,
  type Charge,
  type CostFile,
  type Duty,
  type Home,
  type LotCost,
  type Part,
} from '../lib/landed'

const Small = ({ children }: { children: ReactNode }) => <div style={{ color: C.faint, fontSize: 12 }}>{children}</div>

/** A part of the cost. One that is not added to the goods is grey and says why. */
function PartCell({ part }: { part?: Part }) {
  if (!part) return <Td style={num}>—</Td>
  const counts = part.treatment === 'STOCK'
  return (
    <Td style={{ ...num, color: counts ? C.text : C.faint }}>
      <Value>{money(part.amount)}</Value>
      {!counts && (
        <Small>
          <Word>{labelIn(TREATMENTS, part.treatment)}</Word>
        </Small>
      )}
      {part.actual === null ? (
        <Small>
          <Word>{labelIn(STAGES, part.stage)}</Word>
        </Small>
      ) : (
        !!part.estimate && (
          <Small>
            <Word>Difference to the estimate</Word> <Value>{money(part.variance)}</Value>
          </Small>
        )
      )}
      {part.budget !== null && part.stage !== 'BUDGET' && (
        <Small>
          <Word>Budget</Word> <Value>{money(part.budget)}</Value>
        </Small>
      )}
    </Td>
  )
}

function DutyCell({ duty }: { duty: Duty | null }) {
  if (!duty) return <Td style={num}>—</Td>
  return (
    <Td style={{ ...num, color: duty.state === 'SUSPENDED' ? C.faint : C.text }}>
      <Value>{money(duty.amount)}</Value>
      <Small>
        <Word>{DUTY[duty.state]}</Word>
      </Small>
      {duty.refunded > 0 && (
        <Small>
          <Word>Came back</Word> <Value>{money(duty.refunded)}</Value>
        </Small>
      )}
      {duty.refund_due > 0 && (
        <Small>
          <Word>Approved, not received yet</Word> <Value>{money(duty.refund_due)}</Value>
        </Small>
      )}
    </Td>
  )
}

function Lot({ m, on, l, kinds }: { m: Landed; on: boolean; l: LotCost; kinds: string[] }) {
  return (
    <tr>
      <Td style={{ ...nowrap, color: C.text }}>
        <Value>{l.item_code}</Value>
        <Small>
          <Value>{l.lot_no}</Value>
        </Small>
      </Td>
      <Td style={num}>
        <Value>
          {qty(l.quantity)} {l.uom}
        </Value>
      </Td>
      <Td style={num}>
        <Value>{money(l.goods)}</Value>
      </Td>
      {kinds.map(k => (
        <PartCell key={k} part={l.charges.find(c => c.charge_code === k)} />
      ))}
      <DutyCell duty={l.duty} />
      <Td style={{ ...num, color: C.text, fontWeight: 700 }}>
        {l.total === null ? <Badge color={C.orange}>A part is missing</Badge> : <Value>{money(l.total)}</Value>}
      </Td>
      <Td style={{ ...num, color: C.text }}>
        <Value>{money(l.per_unit)}</Value>
        <Small>
          <Word>{l.final ? 'Final' : 'Not final'}</Word>
          {l.missing?.map(x => (
            <div key={x}>
              <Word>{MISSING[x]}</Word>
            </div>
          ))}
        </Small>
      </Td>
      <Td>
        <Btn small variant="ghost" disabled={!on} onClick={() => m.packing.open(packingForm(l))}>
          PACKING
        </Btn>
      </Td>
    </tr>
  )
}

function Entered({ m, c }: { m: Landed; c: Charge }) {
  return (
    <tr style={{ opacity: c.reversed ? 0.6 : 1 }}>
      <Td style={{ color: C.text }}>
        <Value>{c.charge_code}</Value>
        {c.lot_no && (
          <Small>
            <Value>{c.lot_no}</Value>
          </Small>
        )}
      </Td>
      <Td>
        <Word>{labelIn(STAGES, c.stage)}</Word>
      </Td>
      <Td style={num}>
        <Value>
          {money(c.amount)} {c.currency}
        </Value>
      </Td>
      <Td>
        <Value>{c.charge_date}</Value>
      </Td>
      <Td>
        <Value>{c.invoice_ref || '—'}</Value>
        {c.note && <Small>{c.note}</Small>}
        {c.source && (
          <Small>
            <Word>{CHARGE_SOURCE[c.source]}</Word>
          </Small>
        )}
        {c.also > 0 && <Small>{`Shared with other consignments: ${c.also}`}</Small>}
      </Td>
      <Td>
        {c.reversed ? (
          <>
            <Badge color={C.faint}>Taken back</Badge>
            <Small>{c.reason}</Small>
          </>
        ) : (
          <ReasonButton busy={m.busy} label="TAKE BACK" run={why => m.takeBack(c.id, why)} />
        )}
      </Td>
    </tr>
  )
}

function Buttons({ m, home, file }: { m: Landed; home: Home; file: CostFile }) {
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <Btn small variant="ghost" onClick={() => m.file.choose('')}>
        ALL CONSIGNMENTS
      </Btn>
      <Btn small variant="ghost" onClick={() => downloadCsv(`landed-cost-${file.consignment}`, costRows(file))}>
        DOWNLOAD CSV
      </Btn>
      <Btn small disabled={!home.on || !home.types.length} onClick={() => m.charge.open(chargeForm(file, todayIso()))}>
        + ADD COST
      </Btn>
    </div>
  )
}

function File({ m, home, file }: { m: Landed; home: Home; file: CostFile }) {
  const kinds = kindsIn(file.lots)
  const total = totalOf(file.lots)
  return (
    <>
      <Card title={`${file.consignment} · ${file.currency || ''}`} right={<Buttons m={m} home={home} file={file} />}>
        {!home.types.length && (
          <div style={{ padding: '10px 16px' }}>
            <Hint>Add the kinds of cost first, for example freight.</Hint>
          </div>
        )}
        {file.recalculate && (
          <div style={{ padding: '10px 16px', color: C.orange, fontSize: 13, display: 'flex', gap: 10 }}>
            <Word>New goods came in and carry no share of the costs yet.</Word>
            <Btn small disabled={m.busy || !home.on} onClick={m.divideAgain}>
              DIVIDE AGAIN
            </Btn>
          </div>
        )}
        <Table heads={['GOODS', 'QUANTITY', 'VALUE OF THE GOODS', ...kinds, 'DUTY', 'LANDED COST', 'PER UNIT', '']}>
          {file.lots.map(l => (
            <Lot key={`${l.item_code}|${l.lot_no}`} m={m} on={home.on} l={l} kinds={kinds} />
          ))}
        </Table>
        <div style={{ padding: '10px 16px', textAlign: 'end', color: C.text, fontWeight: 700 }}>
          <Word>Landed cost of the consignment</Word>{' '}
          <Value>
            {money(total)} {file.currency}
          </Value>
        </div>
      </Card>
      <Offers m={m} on={home.on} offers={file.offers} />
      <Card title="ENTERED COSTS">
        {file.charges.length === 0 ? (
          <Empty>No costs yet.</Empty>
        ) : (
          <Table heads={['KIND OF COST', 'STAGE', 'AMOUNT', 'DAY OF THE COST', 'INVOICE', '']}>
            {file.charges.map(c => (
              <Entered key={c.id} m={m} c={c} />
            ))}
          </Table>
        )}
      </Card>
    </>
  )
}

/** The consignments, or the goods of the one that was opened */
export function Costs({ m, home }: { m: Landed; home: Home }) {
  if (m.file.record)
    return (
      <>
        <NoAnswer why={m.file.why} again={m.file.again} />
        <File m={m} home={home} file={m.file.record} />
      </>
    )
  if (m.file.key) return <Waiting why={m.file.why} again={m.file.again} />
  return (
    <Card title="CONSIGNMENTS">
      {home.consignments.length === 0 ? (
        <Empty>No received goods yet. Goods come here from a released import declaration.</Empty>
      ) : (
        <Table
          list="consignments"
          ownFile
          heads={['CONSIGNMENT', 'RECEIVED ON', 'LINES OF GOODS', 'VALUE OF THE GOODS', 'ENTERED COSTS', '']}
        >
          {home.consignments.map(c => (
            <tr key={c.consignment}>
              <Td style={{ color: C.text }}>
                <Value>{c.consignment}</Value>
              </Td>
              <Td>
                <Value>{c.received_on}</Value>
              </Td>
              <Td style={num}>
                <Value>{c.lots}</Value>
              </Td>
              <Td style={num}>
                {c.no_value ? (
                  <Badge color={C.orange}>A part is missing</Badge>
                ) : (
                  <Value>
                    {money(c.goods)} {home.currency}
                  </Value>
                )}
              </Td>
              <Td style={num}>
                <Value>{c.charges}</Value>
              </Td>
              <Td>
                <Btn small variant="ghost" onClick={() => m.file.choose(c.consignment)}>
                  OPEN
                </Btn>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}
