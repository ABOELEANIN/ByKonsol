import { add } from '@/shared/lib/exact'
import { todayIso } from '@/shared/lib/format'
import CurrencySelect from '@/shared/ui/CurrencySelect'
import { Badge, Btn, C, Empty, Field, Input, inputStyle, Td } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import type { Claims } from '../hooks/useClaims'
import { money, type Payment } from '../lib/claims'
import { Card, grid, Hint, nowrap, num, Table, Value } from '@/shared/ui/register'
import { FormWindow } from './parts'

const total = (p: Payment, key: 'duty_estimate' | 'duty_paid') => add(p.lines.map(l => l[key]))

/** Import declarations and the duty customs really received. An estimate is never shown as paid. */
export function PaidDuty({ m }: { m: Claims }) {
  const list = m.lines.PAY
  return (
    <Card title="PAID DUTY">
      {!list && <Waiting why={m.linesWhy} again={() => m.loadLines('PAY')} />}
      {list?.length === 0 && <Empty>No import declaration is lodged yet.</Empty>}
      {!!list?.length && (
        <Table
          list="paid-duty"
          heads={['DECLARATION NO', 'REGIME', 'DUTY, ESTIMATE', 'PAID DUTY', 'DAY', 'CUSTOMS RECEIPT', '']}
        >
          {list.map(p => (
            <tr key={p.declaration_id}>
              <Td style={{ color: C.text }}>
                <Value>{p.declaration_no || '—'}</Value>
              </Td>
              <Td>{p.regime.replace(/_/g, ' ')}</Td>
              <Td style={num}>
                <Value>
                  {money(total(p, 'duty_estimate'))} {p.currency}
                </Value>
              </Td>
              <Td style={num}>
                {p.suspended ? (
                  <Badge color={C.purple}>Suspended</Badge>
                ) : (
                  <Value>{p.paid_on ? `${money(total(p, 'duty_paid'))} ${p.currency}` : '—'}</Value>
                )}
              </Td>
              <Td style={nowrap}>
                <Value>{p.paid_on || '—'}</Value>
              </Td>
              <Td>
                <Value>{p.payment_ref || '—'}</Value>
              </Td>
              <Td>
                {!p.suspended && (
                  <Btn small variant="ghost" onClick={() => m.payment.open({ ...p, paid_on: p.paid_on || todayIso() })}>
                    {p.payment_ref ? 'EDIT' : 'RECORD PAYMENT'}
                  </Btn>
                )}
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

export function PaymentWindow({ m }: { m: Claims }) {
  const { row: p, change, close } = m.payment
  if (!p) return null
  const set = (part: Partial<Payment>) => change(x => ({ ...x, ...part }))
  const save = () =>
    m.savePayment({
      ...{ declaration_id: p.declaration_id, paid_on: p.paid_on, payment_ref: p.payment_ref, currency: p.currency },
      lines: p.lines.map(l => ({ line_id: l.line_id, tax_type: 'DUTY', amount: String(l.duty_paid ?? '') })),
    })
  return (
    <FormWindow title={p.declaration_no || 'PAID DUTY'} busy={m.busy} close={close} save={save}>
      <Hint>Enter the customs duty of each line as it is on the customs receipt, without VAT and other taxes.</Hint>
      <div style={grid}>
        <Field label="CUSTOMS RECEIPT" required>
          <Input value={p.payment_ref || ''} maxLength={100} onChange={e => set({ payment_ref: e.target.value })} />
        </Field>
        <Field label="DAY" required>
          <Input type="date" value={p.paid_on || ''} onChange={e => set({ paid_on: e.target.value })} />
        </Field>
        <Field label="CURRENCY">
          <CurrencySelect style={inputStyle} value={p.currency} onChange={currency => set({ currency })} />
        </Field>
      </div>
      <Table heads={['LINE', 'GOODS/SERVICE', 'DUTY, ESTIMATE', 'PAID DUTY']}>
        {p.lines.map((l, i) => (
          <tr key={l.line_id}>
            <Td>
              <Value>{l.line_no}</Value>
            </Td>
            <Td>
              <Value>{[l.item_code, l.description].filter(Boolean).join(' · ') || '—'}</Value>
            </Td>
            <Td style={num}>
              <Value>{l.duty_estimate === null ? '—' : money(l.duty_estimate)}</Value>
            </Td>
            <Td>
              <Input
                type="number"
                min={0}
                step="any"
                aria-label={`Paid duty for line ${l.line_no}`}
                value={l.duty_paid ?? ''}
                onChange={e =>
                  set({
                    lines: p.lines.map((x, j) => (j === i ? { ...x, duty_paid: e.target.value } : x)),
                  })
                }
              />
            </Td>
          </tr>
        ))}
      </Table>
    </FormWindow>
  )
}
