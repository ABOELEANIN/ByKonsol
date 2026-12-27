import { useState } from 'react'
import { LetterWaits } from '@/features/industrial/letters'
import { labelIn, Named } from '@/features/industrial/parts'
import { Facts } from '@/features/development/parts'
import { Calculation } from '@/shared/ui/Calculation'
import { Btn, C, Empty, Td } from '@/shared/ui/kit'
import { Card, Hint, nowrap, Table, Tick, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useObligations'
import { newChange } from '../lib/forms'
import { ACCOUNTING, ALL_REGIMES, CHARGES, RECOVERY, type Charge, type ImportLine } from '../lib/obligations'
import { chargeSteps, money, totals } from '../lib/steps'
import { Money } from './parts'

function Totals({ lines }: { lines: ImportLine[] }) {
  if (!lines.length) return null
  return (
    <>
      <Card title="TOTAL">
        <Table
          heads={[
            ...['CURRENCY', 'STILL OPEN', 'SUSPENDED UNDER A REGIME', 'DEFERRED', 'TO PAY NOW', 'IN DISPUTE'],
            'AMOUNT UNKNOWN',
          ]}
        >
          {totals(lines).map(t => (
            <tr key={t.currency}>
              <Td style={{ color: C.text }}>
                <Value>{t.currency}</Value>
              </Td>
              <Money n={t.outstanding} />
              <Money n={t.suspended} />
              <Money n={t.deferred} />
              <Money n={t.payable} color={t.payable > 0 ? C.amber : undefined} />
              <Money n={t.disputed} />
              <Td>
                <Value>{t.unknown || ''}</Value>
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
      <div style={{ height: 14 }} />
    </>
  )
}

/** What the amount of a charge is not sure about, said in words */
function Doubt({ c }: { c: Charge }) {
  return (
    <div style={{ color: C.faint, fontSize: 12 }}>
      {c.provisional && <Word>Estimate: customs has not said the amount yet.</Word>}{' '}
      {c.assessed === null && <Word>Unknown: the declaration has no rate of exchange.</Word>}{' '}
      {!c.paid_known && <Word>Nobody has written down yet what was paid.</Word>}
    </div>
  )
}

function ChargeRow({ m, l, c }: { m: Loaded; l: ImportLine; c: Charge }) {
  const treated = c.accounting && c.recovery
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Word>{labelIn(CHARGES, c.component)}</Word>
        <Doubt c={c} />
      </Td>
      <Money n={c.assessed} />
      <Money n={c.paid} />
      <Money n={c.outstanding} />
      <Money n={c.suspended} />
      <Money n={c.deferred} />
      <Money n={c.payable} color={(c.payable ?? 0) > 0 ? C.amber : undefined} />
      <Money n={c.disputed} />
      <Td>
        {treated ? (
          <>
            <Word>{labelIn(ACCOUNTING, c.accounting ?? '')}</Word> · <Word>{labelIn(RECOVERY, c.recovery ?? '')}</Word>
            {c.refunded > 0 && (
              <div>
                <Word>Came back:</Word> <Value>{money(c.refunded)}</Value>
              </div>
            )}
          </>
        ) : (
          <Word>Not set</Word>
        )}
      </Td>
      <Td>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Btn small onClick={() => m.change.open(newChange(l.line_id, c.component))}>
            WRITE DOWN
          </Btn>
          <Calculation steps={chargeSteps(c, l.currency)} />
        </div>
      </Td>
    </tr>
  )
}

/** One import line opened: its facts and every charge with its own numbers */
function Details({ m, l }: { m: Loaded; l: ImportLine }) {
  return (
    <>
      <Facts
        facts={[
          ['HS CODE', l.hs_code],
          ['CUSTOMS VALUE', l.customs_value === null ? null : `${money(l.customs_value)} ${l.value_currency ?? ''}`],
          ['PORT OF FILING (POF)', l.office],
          ['PORT OF DISCHARGE (POD)', l.discharge],
          ['RELEASED ON', l.released_on],
        ]}
      />
      <div style={{ height: 10 }} />
      <Table
        heads={[
          ...['CHARGE', 'ASSESSED', 'PAID', 'STILL OPEN', 'SUSPENDED UNDER A REGIME', 'DEFERRED', 'TO PAY NOW'],
          ...['IN DISPUTE', 'TREATMENT', ''],
        ]}
      >
        {l.parts.map(c => (
          <ChargeRow key={c.component} m={m} l={l} c={c} />
        ))}
      </Table>
    </>
  )
}

function Line({ m, l }: { m: Loaded; l: ImportLine }) {
  const [open, setOpen] = useState(false)
  const [sum] = totals([l])
  return (
    <>
      <tr>
        <Td style={{ ...nowrap, color: C.text }}>
          <Value>
            {l.declaration_no ?? '—'} / {l.line_no}
          </Value>
        </Td>
        <Named code={l.item_code ?? ''} below={l.description} />
        <Td>
          <Word>{labelIn(ALL_REGIMES, l.regime)}</Word>
        </Td>
        <Td style={nowrap}>
          <Value>{l.registered_on ?? ''}</Value>
        </Td>
        <Money n={sum.unknown ? null : sum.outstanding} />
        <Money n={sum.unknown ? null : sum.payable} color={sum.payable > 0 ? C.amber : undefined} />
        <Td>
          <Value>{l.currency}</Value>
        </Td>
        <Td>
          <Btn small variant="ghost" onClick={() => setOpen(!open)}>
            {open ? 'CLOSE' : 'OPEN'}
          </Btn>
        </Td>
      </tr>
      {open && (
        <tr>
          <td colSpan={8} style={{ padding: '4px 14px 16px' }}>
            <Details m={m} l={l} />
          </td>
        </tr>
      )}
    </>
  )
}

/** What is owed on every import line, charge by charge */
export function Owed({ m }: { m: Loaded }) {
  const { lines, waits } = m.home
  return (
    <>
      <Totals lines={lines} />
      <LetterWaits waits={waits} />
      <Card
        title="WHAT IS OWED"
        right={
          <Tick on={m.all} set={m.setAll}>
            Also show what is settled
          </Tick>
        }
      >
        <div style={{ padding: '10px 14px' }}>
          <Hint>
            Suspended duty is owed only if the goods do not leave again or are released for the local market. An
            estimate stays an estimate until customs says the amount.
          </Hint>
        </div>
        {!lines.length ? (
          <Empty>Nothing is owed on imports.</Empty>
        ) : (
          <Table
            list="obligations"
            heads={['DECLARATION', 'GOODS', 'REGIME', 'REGISTERED ON', 'STILL OPEN', 'TO PAY NOW', 'CURRENCY', '']}
          >
            {lines.map(l => (
              <Line key={l.line_id} m={m} l={l} />
            ))}
          </Table>
        )}
      </Card>
    </>
  )
}
