import type { ReactNode } from 'react'
import { Fields, type FieldSpec, type Values } from '@/features/customs/fields'
import { TAXES } from '@/features/customs/names'
import { Field, Input, Select, Td } from '@/shared/ui/kit'
import { grid, Hint, Table, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useFinance'
import {
  DECISION_FIELDS,
  type Figures,
  type File,
  isDeduction,
  money,
  PARTS,
  type Pay,
  ruleFields,
  TAX_CHOICES,
  VALUE_FIELDS,
  type ValueForm,
  valueTotal,
  withTax,
} from '../lib/finance'
import { FormWindow, Money } from './parts'

const gap = { display: 'grid', gap: 14 }
const changeAt = <T,>(rows: T[], i: number, part: Partial<T>) => rows.map((r, n) => (n === i ? { ...r, ...part } : r))
const Amount = (p: { label: string; value: string; put: (value: string) => void }) => (
  <Input type="number" step="any" aria-label={p.label} value={p.value} onChange={e => p.put(e.target.value)} />
)
const LineOf = ({ name, tax }: { name: string; tax: string }) => (
  <>
    <Td>
      <Value>{name}</Value>
    </Td>
    <Td>
      <Word>{TAXES[tax] ?? tax}</Word>
    </Td>
  </>
)
function Head(p: { label: string; number: string; on: string; set: (x: { number?: string; on?: string }) => void }) {
  return (
    <div style={grid}>
      <Field label={p.label} required>
        <Input value={p.number} maxLength={200} onChange={e => p.set({ number: e.target.value })} />
      </Field>
      <Field label="DAY" required>
        <Input type="date" value={p.on} onChange={e => p.set({ on: e.target.value })} />
      </Field>
    </div>
  )
}

function FiguresWindow({ v, f, m }: { v: Figures; f: File; m: Loaded }) {
  const change = m.figures.change
  const put = (i: number, part: Partial<Figures['rows'][number]>) =>
    change(x => ({ ...x, rows: changeAt(x.rows, i, part) }))
  return (
    <FormWindow
      title={v.stage === 'BROKER' ? 'FIGURES OF THE BROKER' : 'ASSESSMENT OF CUSTOMS'}
      busy={m.busy}
      close={m.figures.close}
      save={() => void m.saveFigures(v)}
    >
      <div style={gap}>
        <Hint>
          Enter the amounts as they stand on the paper, in the currency customs is paid in. An empty amount means that
          the paper does not name this tax. The estimate stays beside them.
        </Hint>
        <Head
          label="NUMBER OF THE PAPER"
          number={v.reference}
          on={v.on}
          set={x => change(o => ({ ...o, reference: x.number ?? o.reference, on: x.on ?? o.on }))}
        />
        <Table heads={['LINE', 'TAX', 'BASE', 'RATE', `AMOUNT (${f.currency})`]}>
          {v.rows.map((r, i) => (
            <tr key={r.line + r.tax}>
              <LineOf name={r.name} tax={r.tax} />
              <Td>
                <Amount label="BASE" value={r.base} put={base => put(i, { base })} />
              </Td>
              <Td>
                <Amount label="RATE" value={r.rate} put={rate => put(i, { rate })} />
              </Td>
              <Td>
                <Amount label="AMOUNT" value={r.amount} put={amount => put(i, { amount })} />
              </Td>
            </tr>
          ))}
        </Table>
        <Field label="ADD A TAX">
          <Select
            value=""
            placeholder="— select —"
            options={TAX_CHOICES}
            onChange={tax => change(x => ({ ...x, rows: withTax(x.rows, f.lines, tax) }))}
          />
        </Field>
      </div>
    </FormWindow>
  )
}

function PayWindow({ v, f, m }: { v: Pay; f: File; m: Loaded }) {
  const change = m.pay.change
  return (
    <FormWindow title="PAYMENT TO CUSTOMS" busy={m.busy} close={m.pay.close} save={() => void m.savePay(v)}>
      <div style={gap}>
        <Hint>One payment for each receipt. What customs assessed and is not paid yet is filled in already.</Hint>
        <Head
          label="CUSTOMS RECEIPT"
          number={v.receipt}
          on={v.on}
          set={x => change(o => ({ ...o, receipt: x.number ?? o.receipt, on: x.on ?? o.on }))}
        />
        <Table heads={['LINE', 'TAX', 'STILL PAYABLE', `AMOUNT (${f.currency})`]}>
          {v.rows.map((r, i) => (
            <tr key={r.line + r.tax}>
              <LineOf name={r.name} tax={r.tax} />
              <Money n={r.left} />
              <Td>
                <Amount
                  label="AMOUNT"
                  value={r.amount}
                  put={amount => change(x => ({ ...x, rows: changeAt(x.rows, i, { amount }) }))}
                />
              </Td>
            </tr>
          ))}
        </Table>
      </div>
    </FormWindow>
  )
}

function ValueWindow({ v, m }: { v: ValueForm; m: Loaded }) {
  const change = m.value.change
  const put = (i: number, part: Partial<ValueForm['parts'][number]>) =>
    change(x => ({ ...x, parts: changeAt(x.parts, i, part) }))
  return (
    <FormWindow
      title={`CUSTOMS VALUE · ${v.name}`}
      busy={m.busy}
      close={m.value.close}
      save={() => void m.saveValue(v)}
    >
      <div style={gap}>
        <Hint>The methods are tried in this order. Every addition and every deduction needs its paper.</Hint>
        <Fields
          specs={VALUE_FIELDS}
          values={v.values}
          set={part => change(x => ({ ...x, values: { ...x.values, ...part } }))}
        />
        <Table heads={['WHAT', 'AMOUNT', 'PAPER']}>
          {v.parts.map((p, i) => (
            <tr key={p.kind}>
              <Td>
                <Value>{isDeduction(p.kind) ? '− ' : '+ '}</Value>
                <Word>{PARTS[p.kind]}</Word>
              </Td>
              <Td>
                <Amount label="AMOUNT" value={p.amount} put={amount => put(i, { amount })} />
              </Td>
              <Td>
                <Input
                  aria-label="PAPER"
                  value={p.paper}
                  maxLength={200}
                  onChange={e => put(i, { paper: e.target.value })}
                />
              </Td>
            </tr>
          ))}
          <tr>
            <Td>
              <Word>CUSTOMS VALUE</Word>
            </Td>
            <Td>
              <Value>{money(valueTotal(v.parts))}</Value>
            </Td>
            <Td />
          </tr>
        </Table>
      </div>
    </FormWindow>
  )
}

type Form = { title: string; w: Loaded['rule']; busy: boolean; hint?: ReactNode }
function PlainWindow({
  title,
  w,
  save,
  busy,
  specs,
}: Form & { save: (v: Values) => unknown; specs: (v: Values) => FieldSpec[] }) {
  const v = w.row
  if (!v) return null
  return (
    <FormWindow title={title} busy={busy} close={w.close} save={() => save(v)}>
      <Fields specs={specs(v)} values={v} set={part => w.change(x => ({ ...x, ...part }))} />
    </FormWindow>
  )
}

/** Every window that changes something */
export function Windows({ m }: { m: Loaded }) {
  const { figures, pay, value, decision, rule, file, busy } = m
  return (
    <>
      {figures.row && file && <FiguresWindow v={figures.row} f={file} m={m} />}
      {pay.row && file && <PayWindow v={pay.row} f={file} m={m} />}
      {value.row && <ValueWindow v={value.row} m={m} />}
      <PlainWindow
        {...{ title: 'DECISION ABOUT AN HS CODE', w: decision, save: m.saveDecision, busy }}
        specs={() => DECISION_FIELDS}
      />
      <PlainWindow
        {...{ title: rule.row?.list === 'TARIFF' ? 'VERSION OF THE TARIFF' : 'EXTRA DUTY', w: rule, busy }}
        save={m.saveRule}
        specs={ruleFields}
      />
    </>
  )
}
