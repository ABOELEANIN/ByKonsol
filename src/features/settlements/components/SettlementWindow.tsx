import { Facts } from '@/features/development/parts'
import { labelIn, Num, PAPER_KINDS, Part, qty } from '@/features/industrial/parts'
import { ALL_REGIMES, Money, money } from '@/features/obligations/parts'
import { Calculation } from '@/shared/ui/Calculation'
import { Btn, C, Empty, Td } from '@/shared/ui/kit'
import { PaperList } from '@/shared/ui/PaperList'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { nowrap, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useSettlements'
import { editSettlement, newStep, type Asked } from '../lib/forms'
import { ACTIONS, AMOUNTS, type Kept, type Settlement } from '../lib/settlements'
import { openOf, settlementSteps, sumOf } from '../lib/steps'
import { FormWindow, States } from './parts'

type Shown = { m: Loaded; s: Settlement }

/** Calculated, sent and assessed stand beside each other; what is paid and still open follows the assessment */
function Amounts({ s }: { s: Settlement }) {
  const kept = (stage: Kept['stage'], code: string) =>
    s.kept.find(k => k.stage === stage && k.code === code)?.amount ?? null
  return (
    <Table heads={['AMOUNT', 'CALCULATED NOW', 'APPROVED', 'SENT TO CUSTOMS', 'ASSESSED', 'PAID', 'STILL OPEN']}>
      {AMOUNTS.map(a => {
        const now = {
          DUTY_PRINCIPAL_DUE: s.principal,
          ADDITIONAL_CUSTOMS_CHARGE: s.calc.charge,
          VAT_ON_ADDITIONAL_CUSTOMS_CHARGE: s.calc.vat,
          OTHER_DUTY_ADJUSTMENT: s.other_duty,
          OTHER_VAT_ADJUSTMENT: s.vat_on_duty,
        }[a.value]
        return (
          <tr key={a.value}>
            <Td style={{ color: C.text }}>
              <Word>{a.label}</Word>
            </Td>
            <Money n={now} />
            <Money n={kept('CALCULATED', a.value)} />
            <Money n={kept('SUBMITTED', a.value)} />
            <Money n={kept('ASSESSED', a.value)} />
            <Money n={sumOf(s, a.value)?.paid ?? 0} />
            <Money n={openOf(sumOf(s, a.value))} />
          </tr>
        )
      })}
    </Table>
  )
}

function Payments({ m, s }: Shown) {
  if (!s.payments.length) return <Empty>Nothing was paid yet.</Empty>
  return (
    <Table heads={['PAID ON', 'PAYMENT RECEIPT', ...AMOUNTS.map(a => a.label.toUpperCase()), 'BY', '']}>
      {s.payments.map(p => (
        <tr key={p.id} style={{ opacity: p.undone_why ? 0.6 : 1 }}>
          <Td style={nowrap}>
            <Value>{p.paid_on}</Value>
          </Td>
          <Td>
            <Typed>{[p.receipt, p.undone_why].filter(Boolean).join(' · ')}</Typed>
          </Td>
          <Money n={p.duty} />
          <Money n={p.charge} />
          <Money n={p.vat} />
          <Money n={p.other_duty} />
          <Money n={p.other_vat} />
          <Td>
            <Value>{p.by ?? ''}</Value>
          </Td>
          <Td>
            {!p.undone_why && s.customs !== 'CLOSED' && (
              <ReasonButton busy={m.busy} label="UNDO" run={note => m.undoPayment(p.id, note)} />
            )}
          </Td>
        </tr>
      ))}
    </Table>
  )
}

/** The steps that fit the settlement as it is now: [what is pressed, its words] */
function pressesOf(s: Settlement): [string, string][] {
  if (s.internal === 'DRAFT') return [['REVIEW', 'REVIEWED']]
  if (s.internal === 'REVIEWED') return [['APPROVE', 'APPROVE']]
  const accepted = s.customs === 'ACCEPTED'
  return [
    ...(s.customs === 'ASSESSED' || s.customs === 'DISPUTED'
      ? [['ACCEPT', 'ACCEPT THE ASSESSMENT'] as [string, string]]
      : []),
    ...(accepted && !s.authorised_at ? [['AUTHORISE', 'ALLOW THE PAYMENT'] as [string, string]] : []),
    ...((accepted || s.customs === 'CLOSED') && !s.finance_at
      ? [['FINANCE', 'CONFIRMED BY FINANCE'] as [string, string]]
      : []),
  ]
}
function asksOf(s: Settlement): [Asked, string][] {
  if (s.internal !== 'APPROVED') return []
  if (s.customs === 'NOT_SENT') return [['SUBMIT', 'SEND TO CUSTOMS']]
  if (s.customs === 'CLOSED') return []
  const accepted = s.customs === 'ACCEPTED'
  return [
    ['ASSESS', 'ASSESSMENT OF CUSTOMS'],
    ...(accepted && s.authorised_at && s.paid !== 'PAID' ? [['PAY', 'WRITE A PAYMENT DOWN'] as [Asked, string]] : []),
    ...(accepted && s.paid === 'PAID' ? [['CLOSE', 'CLOSED BY CUSTOMS'] as [Asked, string]] : []),
  ]
}
/** The steps that need a reason */
const reasonsOf = (s: Settlement): [string, string][] => [
  ...(s.internal !== 'DRAFT' && s.customs === 'NOT_SENT' ? [['BACK', 'BACK TO DRAFT'] as [string, string]] : []),
  ...(s.customs === 'ASSESSED' ? [['DISPUTE', 'DISPUTE'] as [string, string]] : []),
  ...(s.customs === 'NOT_SENT' || s.customs === 'SUBMITTED' ? [['WITHDRAW', 'WITHDRAW'] as [string, string]] : []),
]

function Steps({ m, s }: Shown) {
  if (s.internal === 'WITHDRAWN') return null
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
      {s.internal === 'DRAFT' && (
        <Btn small variant="ghost" onClick={() => m.form.open(editSettlement(s))}>
          CHANGE
        </Btn>
      )}
      {pressesOf(s).map(([action, label]) => (
        <Btn key={action} small disabled={m.busy} onClick={() => void m.press(s.id, action)}>
          {label}
        </Btn>
      ))}
      {asksOf(s).map(([action, label]) => (
        <Btn key={action} small onClick={() => m.step.open(newStep(s, action))}>
          {label}
        </Btn>
      ))}
      {reasonsOf(s).map(([action, label]) => (
        <ReasonButton key={action} busy={m.busy} label={label} run={note => m.press(s.id, action, note)} />
      ))}
    </div>
  )
}

const amount = (n: number | null, unit: string | null) => (n === null ? null : `${qty(n)} ${unit ?? ''}`)
const factsOf = (s: Settlement): [string, string | null][] => [
  ['WHY IT HAS TO BE SETTLED', s.cause],
  ['GOODS', [s.item_code, s.description, s.product && `→ ${s.product}`].filter(Boolean).join(' · ')],
  ['HS CODE', s.hs_code],
  ['COUNTRY OF ORIGIN', s.origin],
  ['LOTS', s.lots],
  ['REGISTERED ON', s.registered_on],
  ['RELEASED ON', s.released_on],
  ['PORT OF FILING (POF)', s.pof],
  ['PORT OF DISCHARGE (POD)', s.pod],
  ['IMPORTED', amount(s.imported, s.import_uom)],
  ['QUANTITY TO SETTLE', amount(s.qty, s.uom)],
  ['CUSTOMS VALUE', s.customs_value === null ? null : `${money(s.customs_value)} ${s.value_currency ?? ''}`],
  ['RATE OF EXCHANGE', s.fx_rate === null ? null : String(s.fx_rate)],
  ['RATE OF DUTY', s.duty_rate === null ? null : `${s.duty_rate} %`],
  ['FOUND ON', s.found_on],
  ['HAS TO BE SETTLED SINCE', s.required_on],
  ['LAST DAY TO PAY', s.due_on],
  ['ASSESSMENT', [s.assessment_no, s.assessed_on].filter(Boolean).join(' · ')],
  ['EXCEPTION', s.exception && `${s.exception.exception_no} · ${s.exception.valid_until}`],
  ['PREPARED BY', s.prepared],
  ['APPROVED BY', s.approver],
  ['PAYMENT ALLOWED BY', s.authoriser],
  ['CONFIRMED BY FINANCE', s.finance],
]

export function SettlementWindow({ m, s }: Shown) {
  return (
    <FormWindow
      title={`${s.settlement_no} · ${s.declaration_no ?? '—'} / ${s.line_no}`}
      busy={m.busy}
      close={() => m.show('')}
    >
      <States s={s} /> <Word>{labelIn(ALL_REGIMES, s.regime)}</Word>
      <Facts facts={factsOf(s)} />
      <Part title="AMOUNTS">
        <Amounts s={s} />
        <div style={{ marginTop: 8 }}>
          <Calculation steps={settlementSteps(s)} />
        </div>
        <p style={{ color: C.faint, fontSize: 12 }}>
          <span>{s.rule.basis}</span>{' '}
          {!s.rule.confirmed && <Word>Verify statutory applicability before final regulatory posting.</Word>}
        </p>
        {s.calc.vat === null && (
          <p role="status" style={{ color: C.amber, fontSize: 13 }}>
            The VAT rate on the monthly charge is not known. Set it in the rule of the charge.
          </p>
        )}
      </Part>
      {s.differences.length > 0 && (
        <Part title="DIFFERENCES IT SETTLES">
          <Table heads={['DIFFERENCE', 'MATERIAL', 'LOT', 'QUANTITY', 'DUTY', 'VAT']}>
            {s.differences.map(d => (
              <tr key={d.exposure_no}>
                <Td style={{ color: C.text }}>
                  <Value>{d.exposure_no}</Value>
                </Td>
                <Td>
                  <Value>{d.material}</Value>
                </Td>
                <Td>
                  <Value>{d.lot_no ?? ''}</Value>
                </Td>
                <Num n={d.qty} />
                <Money n={d.duty} />
                <Money n={d.vat} />
              </tr>
            ))}
          </Table>
        </Part>
      )}
      <Part title="PAYMENTS">
        <Payments m={m} s={s} />
      </Part>
      <Part title="PAPERS">
        <PaperList
          papers={s.papers}
          kinds={PAPER_KINDS}
          work={m.papers('SETTLEMENT', s.id)}
          label="Paper of this settlement"
          empty="No papers yet."
        />
      </Part>
      <Part title="WHAT HAPPENED">
        <Table heads={['DAY', 'STEP', 'REFERENCE', 'BY']}>
          {s.events.map(e => (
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
      <Steps m={m} s={s} />
    </FormWindow>
  )
}
