'use client'
// MONEY OF THE RETURN (docs/adr/0117): what the goods are worth at the prices of the first order, and the credit or debit notes.
import { Fields, type FieldSpec, type Values } from '@/features/customs/fields'
import CurrencySelect from '@/shared/ui/CurrencySelect'
import { Btn, C, Field, inputStyle, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Hint, nowrap, num, RecordWindow, Table, Typed, Value, Word } from '@/shared/ui/register'
import { type MoneyModel, useReturnMoney } from '../../hooks/useReturnMoney'
import {
  HINT,
  HOW,
  KIND,
  money,
  MORE_FIELDS,
  NOTE_FIELDS,
  noteForm,
  openWorth,
  type ReturnMoney as Money,
  type ReturnNote,
  SETTLE_FIELDS,
  settleForm,
  STATE,
  tooMuch,
} from '../../lib/returnMoney'

const small: React.CSSProperties = { fontSize: 12, color: C.muted }
const Refused = ({ why }: { why: string }) =>
  why ? (
    <div role="alert" style={{ color: C.red, fontSize: 13, margin: '8px 0' }}>
      {why}
    </div>
  ) : null

function Settled({ n }: { n: ReturnNote }) {
  if (n.removed)
    return (
      <>
        <Word>Removed</Word>: <Typed>{n.removed}</Typed>
      </>
    )
  if (!n.settled_on || !n.settled_how) return <Word>Not paid or set off yet</Word>
  return (
    <>
      <Word>{HOW[n.settled_how]}</Word> <Value>{[n.settled_on, n.settled_ref].filter(Boolean).join(' · ')}</Value>
    </>
  )
}

function Row({ n, m, today, may }: { n: ReturnNote; m: MoneyModel; today: string; may: boolean }) {
  return (
    <tr style={n.removed ? { opacity: 0.6 } : undefined}>
      <Td style={{ color: C.text }}>
        <Word>{KIND[n.kind]}</Word> <Value>{n.no}</Value>
        {n.note && (
          <div style={small}>
            <Typed>{n.note}</Typed>
          </div>
        )}
      </Td>
      <Td style={nowrap}>
        <Value>{n.on}</Value>
      </Td>
      <Td style={num}>
        <Value>{money(n.amount, n.currency)}</Value>
      </Td>
      <Td>
        <Settled n={n} />
      </Td>
      <Td>
        {may && !n.removed && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {!n.settled_on && (
              <Btn small disabled={m.busy} onClick={() => m.open(() => m.settle.open(settleForm(n, today)))}>
                PAID OR SET OFF
              </Btn>
            )}
            <ReasonButton busy={m.busy} label="REMOVE" run={why => m.remove(n.id, why)} />
          </div>
        )}
      </Td>
    </tr>
  )
}

type WindowProps = { m: MoneyModel; w: MoneyModel['note']; title: string; save: (v: Values) => unknown }
function Window({ m, w, title, save, specs, more }: WindowProps & { specs: FieldSpec[]; more?: FieldSpec[] }) {
  const v = w.row
  if (!v) return null
  const set = (part: Values) => w.change(x => ({ ...x, ...part }))
  return (
    <RecordWindow kicker="MONEY OF THE RETURN" title={title} busy={m.busy} close={w.close} save={() => save(v)}>
      <Refused why={m.why} />
      <Fields specs={specs} values={v} set={set} />
      {more && (
        <>
          <Field label="CURRENCY" required>
            <CurrencySelect value={v.currency} onChange={currency => set({ currency })} style={inputStyle} />
          </Field>
          <Fields specs={more} values={v} set={set} />
        </>
      )}
    </RecordWindow>
  )
}

function Worth({ x }: { x: Money }) {
  return (
    <>
      {x.worth.map(w => (
        <div key={w.currency}>
          <Word>Value of the goods at the prices of the first order</Word>: <Value>{money(w.amount, w.currency)}</Value>{' '}
          · <Word>Not on a note yet</Word>: <Value>{money(Math.max(0, openWorth(w)), w.currency)}</Value>
        </div>
      ))}
      {tooMuch(x) && (
        <div style={{ color: C.amber }}>The notes say more than the goods are worth. Check the amounts.</div>
      )}
    </>
  )
}

export default function ReturnMoney({ shipmentId }: { shipmentId: string }) {
  const m = useReturnMoney(shipmentId)
  const x = m.money
  if (!x) return <Refused why={m.why} />
  const windowOpen = m.note.row || m.settle.row
  return (
    <section aria-label="MONEY OF THE RETURN" style={{ borderTop: `1px solid ${C.border}`, paddingTop: 14 }}>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', color: C.text }}>
        <strong>MONEY OF THE RETURN</strong>
        <span style={{ color: x.state === 'DONE' ? C.green : x.state === 'WAIT' ? C.muted : C.amber }}>
          {STATE[x.state]}
        </span>
      </div>
      <Hint>{HINT[x.side]}</Hint>
      <Worth x={x} />
      {!windowOpen && <Refused why={m.why} />}
      {x.notes.length > 0 && (
        <Table list="return-notes" heads={['NOTE OF THE RETURN', 'DAY', 'AMOUNT', 'PAID OR SET OFF', '']}>
          {x.notes.map(n => (
            <Row key={n.id} {...{ n, m, today: x.today, may: x.may }} />
          ))}
        </Table>
      )}
      {x.may && (
        <div style={{ marginTop: 10 }}>
          <Btn small variant="ghost" onClick={() => m.open(() => m.note.open(noteForm(x)))}>
            + CREDIT OR DEBIT NOTE
          </Btn>
        </div>
      )}
      <Window
        {...{ m, w: m.note, title: 'CREDIT OR DEBIT NOTE', save: m.saveNote }}
        specs={NOTE_FIELDS}
        more={MORE_FIELDS}
      />
      <Window
        {...{ m, w: m.settle, title: 'THE NOTE WAS PAID OR SET OFF', save: m.saveSettled }}
        specs={SETTLE_FIELDS}
      />
    </section>
  )
}
