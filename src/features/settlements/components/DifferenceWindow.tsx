import { Facts } from '@/features/development/parts'
import { labelIn, Num, PAPER_KINDS, Part, qty } from '@/features/industrial/parts'
import { ALL_REGIMES, money } from '@/features/obligations/parts'
import { Badge, Btn, C, Empty, Td } from '@/shared/ui/kit'
import { PaperList } from '@/shared/ui/PaperList'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useSettlements'
import { fromReport, newAnswer } from '../lib/forms'
import { ANSWER_STATES, ANSWERS, DIFFERENCES, type Answer, type Found } from '../lib/settlements'
import { FoundState } from './FoundTab'
import { FormWindow } from './parts'

const cause = (f: Found) => `${f.year}: ${f.product} ← ${f.material}, ${qty(f.left_qty)} ${f.uom ?? ''}`
const both = (before: number | null, now: number | null, as: (n: number) => string) =>
  [before, now].map(n => (n === null ? '—' : as(n))).join(' → ')

/** The orders it comes from, each with the figures that were accepted on the day it was finished */
function Orders({ f }: { f: Found }) {
  if (!f.orders.length) return <Empty>No orders are kept for this report. Prepare a new version of it.</Empty>
  return (
    <Table
      heads={['ORDER', 'FINISHED ON', 'ACCEPTED FIGURES', 'ACCEPTED', 'REALLY USED', 'TOO MUCH', 'LESS THAN ACCEPTED']}
    >
      {f.orders.map(o => (
        <tr key={o.order_no}>
          <Td style={{ color: C.text }}>
            <Value>{o.order_no}</Value>
          </Td>
          <Td style={nowrap}>
            <Value>{o.finished_on ?? ''}</Value>
          </Td>
          <Td>
            <Value>{o.figures ?? '—'}</Value>
          </Td>
          <Num n={o.accepted} />
          <Num n={o.actual} />
          <Num n={o.excess} bad={(o.excess ?? 0) > 0} />
          <Num n={o.favourable} />
        </tr>
      ))}
    </Table>
  )
}

function AnswerRow({ m, a }: { m: Loaded; a: Answer }) {
  return (
    <div style={{ borderTop: `1px solid ${C.line}`, padding: '10px 0' }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <Badge color={a.status === 'APPROVED' ? C.green : a.status === 'PROPOSED' ? C.amber : C.red}>
          {labelIn(ANSWER_STATES, a.status)}
        </Badge>
        <Word>{labelIn(ANSWERS, a.kind)}</Word>
        <Value>
          {[qty(a.qty), a.reference, a.reason, a.day, a.by, a.decider, a.decided_why].filter(Boolean).join(' · ')}
        </Value>
      </div>
      <PaperList
        papers={a.papers}
        kinds={PAPER_KINDS}
        work={m.papers('EXPOSURE_ANSWER', a.id)}
        label="Paper of this answer"
        empty="No papers yet."
      />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
        {a.status === 'PROPOSED' && (
          <>
            <Btn small disabled={m.busy} onClick={() => void m.answerStep(a.id, 'APPROVE')}>
              APPROVE
            </Btn>
            <ReasonButton busy={m.busy} label="REFUSE" run={note => m.answerStep(a.id, 'REFUSE', note)} />
          </>
        )}
        {a.status === 'APPROVED' && (
          <ReasonButton busy={m.busy} label="TAKE BACK" run={note => m.answerStep(a.id, 'TAKE_BACK', note)} />
        )}
      </div>
    </div>
  )
}

const WHAT = [
  { value: 'FOUND', label: 'Found' },
  { value: 'CHANGED', label: 'Changed' },
  { value: 'GONE', label: 'Not found any more' },
]
function History({ f }: { f: Found }) {
  return (
    <Table heads={['DAY', 'WHAT', 'VERSION OF THE REPORT', 'QUANTITY', 'DUTY']}>
      {(f.history ?? []).map(h => (
        <tr key={h.id}>
          <Td style={nowrap}>
            <Value>{h.day}</Value>
          </Td>
          <Td>
            <Word>{labelIn(WHAT, h.what)}</Word>
          </Td>
          <Td>
            <Value>{h.version}</Value>
          </Td>
          <Td style={nowrap}>
            <Value>{both(h.qty_before, h.qty, qty)}</Value>
          </Td>
          <Td style={nowrap}>
            <Value>{both(h.duty_before, h.duty, money)}</Value>
          </Td>
        </tr>
      ))}
    </Table>
  )
}

function Summary({ f }: { f: Found }) {
  const sum = (n: number) => `${money(n)} ${f.currency ?? ''}`
  const amount = (n: number) => `${qty(n)} ${f.uom ?? ''}`
  return (
    <Facts
      facts={[
        ['YEAR', f.year],
        ['DECLARATION', f.declaration_no && `${f.declaration_no} / ${f.line_no}`],
        ['GOODS', [f.site_code, f.product, f.material, f.lot_no].filter(Boolean).join(' · ')],
        ['QUANTITY', amount(f.qty)],
        ['DUTY', sum(f.duty)],
        ['VAT', sum(f.vat)],
        ['SETTLEMENTS', f.settlements],
        ['QUANTITY WITHOUT AN ANSWER', amount(f.left_qty)],
        ['DUTY WITHOUT AN ANSWER', sum(f.left_duty)],
      ]}
    />
  )
}

/** What can be done with the rest: a payment only for duty or VAT, another answer always */
function NextSteps({ m, f }: { m: Loaded; f: Found }) {
  if (!f.year_open || f.state === 'GONE' || f.left_qty <= 0) return null
  if (f.kind === 'NO_SHARE')
    return (
      <Hint>
        Approve the shares of the imports on the page YEARLY RECONCILIATION, tab SHARED ORDERS. Then prepare a new
        version of the report.
      </Hint>
    )
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '12px 0' }}>
      {f.kind === 'EXCESS' && f.left_duty + f.left_vat > 0 && (
        <Btn small onClick={() => m.form.open(fromReport(f, cause(f)))}>
          PREPARE A SETTLEMENT
        </Btn>
      )}
      <Btn small variant="ghost" onClick={() => m.answer.open(newAnswer(f))}>
        ANSWER WITHOUT A PAYMENT
      </Btn>
    </div>
  )
}

/** One difference: where it comes from, what is left of it, and what answers it */
export function DifferenceWindow({ m }: { m: Loaded }) {
  const f = m.seen
  if (!f) return null
  return (
    <FormWindow title={f.exposure_no} busy={m.busy} close={() => m.see('')}>
      <FoundState f={f} /> <Word>{labelIn(DIFFERENCES, f.kind)}</Word> <Word>{labelIn(ALL_REGIMES, f.regime)}</Word>
      <Summary f={f} />
      <NextSteps m={m} f={f} />
      <Part title="PRODUCTION ORDERS">
        <Orders f={f} />
      </Part>
      <Part title="ANSWERS">
        {f.answers.length ? f.answers.map(a => <AnswerRow key={a.id} m={m} a={a} />) : <Empty>No answers yet.</Empty>}
      </Part>
      <Part title="WHAT HAPPENED">
        <History f={f} />
      </Part>
    </FormWindow>
  )
}
