import { Fields } from '@/features/customs/fields'
import { money } from '@/features/obligations/parts'
import { C } from '@/shared/ui/kit'
import { Hint, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useSettlements'
import { answerFields, settlementFields, stepFields, TITLES } from '../lib/forms'
import type { Settlement } from '../lib/settlements'
import { FormWindow } from './parts'

export function SettlementForm({ m }: { m: Loaded }) {
  const f = m.form.row
  if (!f) return null
  const line = m.home.lines.find(l => l.line_id === f.line_id)
  return (
    <FormWindow title="SETTLEMENT WITH CUSTOMS" busy={m.busy} close={m.form.close} save={() => m.save(f)}>
      <Fields
        specs={settlementFields(m.home.lines, !!(f.id || f.report_id))}
        values={f}
        set={part => m.form.change(x => ({ ...x, ...part }))}
      />
      {f.report_id && (
        <Hint>
          The duty and the VAT come from the differences of the yearly report. For a part of them, enter a smaller
          quantity.
        </Hint>
      )}
      {line && !f.report_id && (
        <Hint>
          {`The whole line bears ${money(line.duty)} duty and ${money(line.vat)} VAT in ${line.currency}. Enter only the part that has to be settled. The charge counts from ${line.registered_on}.`}
        </Hint>
      )}
    </FormWindow>
  )
}

/** A rule that nobody confirmed lets nothing out without an exception, whatever is typed as a note */
function RuleBehind({ s }: { s: Settlement }) {
  if (s.rule.confirmed || s.principal === 0) return null
  if (s.exception)
    return (
      <p style={{ color: C.amber, fontSize: 13 }}>
        <Word>It goes out with this exception:</Word>{' '}
        <Value>{`${s.exception.exception_no} · ${s.exception.valid_until}`}</Value>
      </p>
    )
  return (
    <Hint>
      No official source confirms the rule of the monthly charge yet. It can be sent only with an exception that another
      person approved: tab EXCEPTIONS.
    </Hint>
  )
}

export function StepForm({ m }: { m: Loaded }) {
  const f = m.step.row
  if (!f) return null
  const s = m.home.settlements.find(x => x.id === f.id)
  return (
    <FormWindow
      title={TITLES[f.action as keyof typeof TITLES]}
      busy={m.busy}
      close={m.step.close}
      save={() => m.saveStep(f)}
    >
      {s && f.action === 'SUBMIT' && <RuleBehind s={s} />}
      <Fields specs={stepFields(f.action)} values={f} set={part => m.step.change(x => ({ ...x, ...part }))} />
    </FormWindow>
  )
}

export function AnswerForm({ m }: { m: Loaded }) {
  const f = m.answer.row
  if (!f) return null
  return (
    <FormWindow title="ANSWER WITHOUT A PAYMENT" busy={m.busy} close={m.answer.close} save={() => m.saveAnswer(f)}>
      <Hint>Another person approves it, after the document of the authority was added.</Hint>
      <Fields specs={answerFields} values={f} set={part => m.answer.change(x => ({ ...x, ...part }))} />
    </FormWindow>
  )
}
