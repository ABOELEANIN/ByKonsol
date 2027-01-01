import { Facts } from '@/features/development/parts'
import { ReportFiles } from '@/features/documents/print'
import { labelIn, Named, Num, PAPER_KINDS, Part, qty } from '@/features/industrial/parts'
import { ACCOUNTING, ALL_REGIMES, Money, money } from '@/features/obligations/parts'
import { AMOUNTS } from '@/features/settlements/parts'
import { Calculation } from '@/shared/ui/Calculation'
import { Btn, C, Td } from '@/shared/ui/kit'
import { PaperList } from '@/shared/ui/PaperList'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { nowrap, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useAdjustments'
import { ACTIONS, CAUSES, PLACES, QUANTITIES, type Adjustment, type Status } from '../lib/adjustments'
import { editAdjustment, newStep, STEP_TITLES } from '../lib/forms'
import { REPORT_TITLE, reportParts } from '../lib/report'
import { beforeAfter, costSteps, counts, partsAs, placed, wholeOf } from '../lib/sums'
import { InTheBooks, Notices } from './FinanceParts'
import { Currencies, RateDifferences } from './RateParts'
import { FormWindow, State } from './parts'

type Shown = { m: Loaded; a: Adjustment }

function Costs({ a }: { a: Adjustment }) {
  return (
    <>
      <Table
        heads={[
          ...['GOODS', 'QUANTITY', 'LANDED COST FIRST', 'EARLIER ADJUSTMENTS', 'LANDED COST BEFORE', 'CHANGE'],
          ...['LANDED COST AFTER', 'COST OF ONE UNIT BEFORE', 'COST OF ONE UNIT AFTER', 'DIFFERENCE %'],
        ]}
      >
        {a.lots.map(l => {
          const b = beforeAfter(l)
          return (
            <tr key={`${l.item_code}/${l.lot_no}`}>
              <Named code={l.item_code} below={l.lot_no} />
              <Td style={nowrap}>
                <Value>{`${qty(l.qty)} ${l.uom ?? ''}`}</Value>
              </Td>
              <Money n={l.original.total} />
              <Money n={l.earlier} />
              <Money n={b.before} />
              <Money n={l.capitalised} />
              <Money n={b.after} />
              <Num n={b.unitBefore} />
              <Num n={b.unitAfter} />
              <Num n={b.percent} />
            </tr>
          )
        })}
      </Table>
      {a.lots.map(l => (
        <div key={`${l.item_code}/${l.lot_no}`} style={{ marginTop: 8 }}>
          <Calculation steps={costSteps(l, a.currency)} />
        </div>
      ))}
    </>
  )
}

function Treatments({ a }: { a: Adjustment }) {
  return (
    <>
      <Table heads={['AMOUNT', 'VALUE', 'TREATMENT', 'ACCOUNT', 'WHAT IT STANDS ON']}>
        {a.parts.map(p => (
          <tr key={p.code}>
            <Td style={{ color: C.text }}>
              <Word>{labelIn(AMOUNTS, p.code)}</Word>
            </Td>
            <Money n={p.amount} />
            <Td>
              {p.accounting ? (
                <Word>{labelIn(ACCOUNTING, p.accounting)}</Word>
              ) : (
                <span style={{ color: C.amber }}>Not decided yet</span>
              )}
            </Td>
            <Td>
              <Value>{p.account ?? ''}</Value>
            </Td>
            <Td>
              <Typed>{p.basis ?? ''}</Typed>
            </Td>
          </tr>
        ))}
      </Table>
      {a.parts.some(p => !p.accounting) && (
        <p role="status" style={{ color: C.amber, fontSize: 13 }}>
          Finance has not decided every amount. Set the treatment on the page CUSTOMS OBLIGATIONS, then save this again.
        </p>
      )}
    </>
  )
}

function Places({ a }: { a: Adjustment }) {
  return (
    <>
      <Facts
        facts={[
          ...PLACES.map(p => [p.label.toUpperCase(), money(placed(a, p.value))] as [string, string]),
          ['EXPENSE', money(partsAs(a, 'EXPENSE'))],
          ['MONEY TO GET BACK', money(partsAs(a, 'RECEIVABLE'))],
          ['ALL AMOUNTS', money(wholeOf(a))],
        ]}
      />
      <Table heads={['LOT', ...QUANTITIES.map(q => q.label), 'WHY IT IS DIVIDED BY HAND']}>
        {a.lots.map(l => (
          <tr key={`${l.item_code}/${l.lot_no}`}>
            <Named code={l.lot_no} below={l.item_code} />
            {QUANTITIES.map(q => (
              <Num key={q.key} n={l[q.key]} />
            ))}
            <Td>
              <Typed>{l.by_hand_why ?? ''}</Typed>
            </Td>
          </tr>
        ))}
      </Table>
    </>
  )
}

/** What Finance can do next, each step with its evidence */
const NEXT: Partial<Record<Status, string>> = {
  ...{ APPROVED: 'NOTIFIED', NOTIFIED: 'ACKNOWLEDGED', DISPUTED: 'ACKNOWLEDGED', ACKNOWLEDGED: 'TREATED' },
  ...{ TREATED: 'POSTED', POSTED: 'RECONCILED', RECONCILED: 'CLOSED' },
}
function Before({ m, a }: Shown) {
  return (
    <>
      {a.status === 'DRAFT' && !a.reverses_id && (
        <Btn small variant="ghost" onClick={() => m.form.open(editAdjustment(a))}>
          CHANGE
        </Btn>
      )}
      {a.status === 'DRAFT' ? (
        <Btn small disabled={m.busy} onClick={() => void m.press(a.id, 'REVIEWED')}>
          REVIEWED
        </Btn>
      ) : (
        <>
          <Btn small disabled={m.busy} onClick={() => void m.press(a.id, 'APPROVED')}>
            APPROVE
          </Btn>
          <ReasonButton busy={m.busy} label="BACK TO DRAFT" run={note => m.press(a.id, 'BACK', note)} />
        </>
      )}
      <ReasonButton busy={m.busy} label="WITHDRAW" run={note => m.press(a.id, 'WITHDRAWN', note)} />
    </>
  )
}
function After({ m, a }: Shown) {
  const next = NEXT[a.status]
  return (
    <>
      {next && (
        <Btn small onClick={() => m.step.open(newStep(a, next))}>
          {STEP_TITLES[next]}
        </Btn>
      )}
      {a.status === 'POSTED' && (
        <Btn small variant="ghost" onClick={() => m.step.open(newStep(a, 'POSTED'))}>
          ANOTHER ENTRY IN THE BOOKS
        </Btn>
      )}
      {['NOTIFIED', 'ACKNOWLEDGED', 'TREATED'].includes(a.status) && (
        <ReasonButton busy={m.busy} label="FINANCE DISAGREES" run={note => m.press(a.id, 'DISPUTED', note)} />
      )}
      {!a.reverses_id && !a.reversed_by && (
        <ReasonButton busy={m.busy} label="REVERSE" run={note => m.reverse(a.id, note)} />
      )}
    </>
  )
}

const factsOf = (a: Adjustment): [string, string | null][] => [
  ['CAUSE', labelIn(CAUSES, a.cause)],
  ['REASON', a.reason],
  ['NUMBER OF THE PAPER', a.reference],
  ['SETTLEMENT', a.settlement?.settlement_no ?? null],
  ['REVERSES', a.reverses],
  ['REVERSED BY', a.reversed_by],
  ['GOODS', a.description],
  ['HS CODE', a.hs_code],
  ['REGISTERED ON', a.registered_on],
  ['PORT OF FILING (POF)', a.pof],
  ['PORT OF DISCHARGE (POD)', a.pod],
  ['DAY IN THE BOOKS', a.booked_on],
  ['FISCAL YEAR', a.year],
  ['PREPARED BY', a.prepared],
  ['REVIEWED BY', a.reviewer],
  ['APPROVED BY', [a.approver, a.approved_on].filter(Boolean).join(' · ')],
  ['PERSON OF FINANCE', a.finance],
  ['FINANCE ANSWERS UNTIL', a.answer_by],
]

export function AdjustmentWindow({ m, a }: Shown) {
  return (
    <FormWindow
      title={`${a.adjustment_no} · v${a.version} · ${a.declaration_no ?? '—'} / ${a.line_no}`}
      busy={m.busy}
      close={() => m.show('')}
    >
      <State of={a.status} /> <Word>{labelIn(ALL_REGIMES, a.regime)}</Word>
      <Facts facts={factsOf(a)} />
      <Part title="THE LANDED COST BEFORE AND AFTER">
        <Costs a={a} />
      </Part>
      <Part title="THE AMOUNTS AND THEIR TREATMENT">
        <Currencies a={a} />
        <Treatments a={a} />
      </Part>
      <Part title="WHERE THE CHANGE BELONGS">
        <Places a={a} />
      </Part>
      <Part title="REPORT FOR FINANCE">
        <ReportFiles
          title={REPORT_TITLE}
          parts={reportParts(a)}
          file={`landed-cost-${a.adjustment_no}`}
          flash={m.flash}
        />
      </Part>
      <InTheBooks a={a} />
      <RateDifferences a={a} />
      <Notices a={a} />
      <Part title="PAPERS">
        <PaperList
          papers={a.papers}
          kinds={PAPER_KINDS}
          work={m.papers('COST_ADJUSTMENT', a.id)}
          label="Paper of this adjustment"
          empty="No papers yet."
        />
      </Part>
      <Part title="WHAT HAPPENED">
        <Table heads={['DAY', 'STEP', 'REFERENCE', 'BY']}>
          {a.events.map(e => (
            <tr key={e.id}>
              <Td style={nowrap}>
                <Value>{e.happened_on}</Value>
              </Td>
              <Td style={{ color: C.text }}>
                <Word>{labelIn(ACTIONS, e.action)}</Word>
              </Td>
              <Td>
                <Typed>{[e.reference, e.note].filter(Boolean).join(' · ')}</Typed>
              </Td>
              <Td>
                <Value>{e.by ?? ''}</Value>
              </Td>
            </tr>
          ))}
        </Table>
      </Part>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
        {counts(a) ? <After m={m} a={a} /> : a.status !== 'WITHDRAWN' && <Before m={m} a={a} />}
      </div>
    </FormWindow>
  )
}
