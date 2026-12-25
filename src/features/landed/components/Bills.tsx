import { Badge, Btn, C, Empty, Field, Input, Td } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { Card, grid, Hint, nowrap, num, RecordWindow, Table, Value, Word } from '@/shared/ui/register'
import type { Bills as BillsHook } from '../hooks/useBills'
import {
  BILL_ACTION,
  BILL_EVENT,
  BILL_STATUS,
  billGap,
  billSteps,
  taxGap,
  stepForm,
  type Bill,
  type BillForm,
  type StepForm,
} from '../lib/bills'
import { money } from '../lib/landed'

const TONE = { good: C.green, open: C.orange, gone: C.faint }

function Steps({ bill }: { bill: Bill }) {
  return (
    <details style={{ fontSize: 12, color: C.faint, marginTop: 4 }}>
      <summary style={{ cursor: 'pointer' }}>History</summary>
      {bill.events.map(e => (
        <div key={e.id}>
          <Value>{e.day}</Value> · <Word>{BILL_EVENT[e.action]}</Word>{' '}
          <Value>{[money(e.amount), e.reference, e.by, e.note].filter(Boolean).join(' · ')}</Value>
        </div>
      ))}
    </details>
  )
}

/** The tax under an amount; nothing where there is none */
const Tax = ({ n }: { n: number | null }) =>
  n === null ? null : (
    <div style={{ color: C.faint, fontSize: 12 }}>
      <Word>Tax</Word> <Value>{money(n)}</Value>
    </div>
  )

function Row({ m, on, b }: { m: BillsHook; on: boolean; b: Bill }) {
  const [status, gap, tax] = [BILL_STATUS[b.status], billGap(b), taxGap(b)]
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Value>{b.bill_no}</Value>
        <div style={{ color: C.faint, fontSize: 12 }}>
          <Value>{b.billed_on}</Value>
        </div>
      </Td>
      <Td>
        <Value>{b.contract}</Value>
        <div style={{ color: C.faint, fontSize: 12 }}>
          <Value>{`${b.consignment} · ${b.charge_code}`}</Value>
        </div>
      </Td>
      <Td style={num}>
        <Value>{b.expected === null ? '—' : `${money(b.expected)} ${b.currency}`}</Value>
        <Tax n={b.tax_expected} />
      </Td>
      <Td style={{ ...num, color: C.text }}>
        <Value>{`${money(b.amount)} ${b.currency}`}</Value>
        <Tax n={b.tax} />
      </Td>
      <Td style={{ ...num, color: gap || tax ? C.orange : undefined }}>
        <Value>{money(gap)}</Value>
        <Tax n={tax} />
      </Td>
      <Td>
        <Badge color={TONE[status.tone]}>{status.label}</Badge>
        {b.agreed !== null && <Value> {money(b.agreed)}</Value>}
        <Steps bill={b} />
      </Td>
      <Td style={nowrap}>
        <div style={{ display: 'flex', gap: 6 }}>
          {billSteps(b).map(a => (
            <Btn
              key={a}
              small
              variant={a === 'WITHDRAW' ? 'ghost' : undefined}
              disabled={!on || m.busy}
              onClick={() => m.step.open(stepForm(b, a))}
            >
              {BILL_ACTION[a]}
            </Btn>
          ))}
        </div>
      </Td>
    </tr>
  )
}

/** What lines, ports and forwarders billed, beside what their contract gives */
export function Bills({ m, on }: { m: BillsHook; on: boolean }) {
  return (
    <Card title="BILLS OF SERVICE PROVIDERS">
      <div style={{ padding: '10px 16px' }}>
        <Hint>
          Enter a bill beside the price of its contract, on the tab CONSIGNMENTS. A bill that fits is an actual cost at
          once. One that differs is no cost before a second person accepts it, or an amount is agreed.
        </Hint>
      </div>
      <NoAnswer why={m.why} again={m.load} />
      {m.list?.length === 0 && <Empty>No bills yet.</Empty>}
      {!!m.list?.length && (
        <Table
          list="provider-bills"
          heads={['BILL', 'CONTRACT', 'CONTRACT GIVES', 'BILLED', 'DIFFERENCE', 'STATUS', '']}
        >
          {m.list.map(b => (
            <Row key={b.id} m={m} on={on} b={b} />
          ))}
        </Table>
      )}
    </Card>
  )
}

export function BillWindow({ m }: { m: BillsHook }) {
  const { row: f, change, close } = m.bill
  if (!f) return null
  const set = (part: Partial<BillForm>) => change(x => ({ ...x, ...part }))
  return (
    <RecordWindow
      kicker="BILLS OF SERVICE PROVIDERS"
      title="ENTER BILL"
      busy={m.busy}
      close={close}
      save={() => m.saveBill(f)}
    >
      <div style={{ color: C.sec, fontSize: 13, marginBottom: 10 }}>
        <Value>{`${f.consignment} · ${f.contract}`}</Value>
      </div>
      <div style={grid}>
        <Field label="BILL NUMBER" required>
          <Input value={f.bill_no} maxLength={100} onChange={e => set({ bill_no: e.target.value })} />
        </Field>
        <Field label="DAY OF THE BILL" required>
          <Input type="date" value={f.billed_on} onChange={e => set({ billed_on: e.target.value })} />
        </Field>
        <Field label="AMOUNT WITHOUT TAX" required>
          <Input
            type="number"
            min={0}
            step="0.01"
            placeholder={f.currency}
            value={f.amount}
            onChange={e => set({ amount: e.target.value })}
          />
        </Field>
        <Field label="TAX" required={Number(f.tax_pct) > 0}>
          <Input
            type="number"
            min={0}
            step="0.01"
            placeholder={f.tax_pct ? `${f.tax_pct} %` : f.currency}
            value={f.tax}
            onChange={e => set({ tax: e.target.value })}
          />
        </Field>
        <Field label="NOTE">
          <Input value={f.note} maxLength={2000} onChange={e => set({ note: e.target.value })} />
        </Field>
      </div>
    </RecordWindow>
  )
}

export function BillStepWindow({ m }: { m: BillsHook }) {
  const { row: f, change, close } = m.step
  if (!f) return null
  const set = (part: Partial<StepForm>) => change(x => ({ ...x, ...part }))
  return (
    <RecordWindow
      kicker="BILLS OF SERVICE PROVIDERS"
      title={BILL_ACTION[f.action]}
      busy={m.busy}
      close={close}
      save={() => m.takeStep(f)}
    >
      <div style={{ color: C.sec, fontSize: 13, marginBottom: 10 }}>
        <Value>{f.bill_no}</Value>
      </div>
      <div style={grid}>
        {f.action === 'SETTLE' && (
          <Field label="AGREED AMOUNT" required>
            <Input type="number" min={0} step="0.01" value={f.agreed} onChange={e => set({ agreed: e.target.value })} />
          </Field>
        )}
        {f.action !== 'WITHDRAW' && (
          <Field label="NUMBER OF THE PAPER" required={f.action === 'SETTLE'}>
            <Input value={f.reference} maxLength={200} onChange={e => set({ reference: e.target.value })} />
          </Field>
        )}
        <Field label="REASON" required>
          <Input value={f.note} maxLength={2000} onChange={e => set({ note: e.target.value })} />
        </Field>
      </div>
    </RecordWindow>
  )
}
