import { Btn, C, Input, Select, Td } from '@/shared/ui/kit'
import { Hint, num, Table, Value, Word } from '@/shared/ui/register'
import { TAX_BASES, TAX_TYPES, withTax, type Tax, type TaxForm } from '../lib/taxes'
import { amount, labelIn } from '../lib/zones'

type Change = (part: Partial<TaxForm> | null) => void

function TaxRow({ t, set }: { t: TaxForm; set: Change }) {
  return (
    <tr>
      <Td>
        <Select
          aria-label="Tax"
          value={t.tax_type}
          onChange={tax_type => set({ tax_type })}
          placeholder="Choose a tax"
          options={TAX_TYPES}
        />
      </Td>
      <Td>
        <Select
          aria-label="Worked out on"
          value={t.base}
          onChange={base => set({ base })}
          placeholder="Choose a value"
          options={TAX_BASES}
        />
      </Td>
      <Td>
        <Input
          aria-label="Rate of the tax"
          type="number"
          min={0}
          step="any"
          value={t.rate_pct}
          onChange={e => set({ rate_pct: e.target.value })}
          style={{ width: 90 }}
        />
      </Td>
      <Td>
        <Input
          aria-label="Law or paper of the rate"
          value={t.paper}
          maxLength={200}
          onChange={e => set({ paper: e.target.value })}
        />
      </Td>
      <Td>
        <Btn small variant="ghost" color={C.red} onClick={() => set(null)}>
          REMOVE
        </Btn>
      </Td>
    </tr>
  )
}

/** The taxes of a certificate while it is written */
export function TaxRows({ taxes, change }: { taxes: TaxForm[]; change: (taxes: TaxForm[]) => void }) {
  const set =
    (id: number): Change =>
    part =>
      change(part ? taxes.map(t => (t.id === id ? { ...t, ...part } : t)) : taxes.filter(t => t.id !== id))
  return (
    <>
      <div style={{ margin: '10px 0' }}>
        <Btn small variant="ghost" onClick={() => change(withTax(taxes))}>
          + TAX
        </Btn>
      </div>
      <Hint>
        VAT and other taxes beside the duty. The app knows no rate: enter each with the law or paper that gives it.
      </Hint>
      {taxes.length > 0 && (
        <Table heads={['TAX', 'WORKED OUT ON', 'RATE %', 'LAW OR PAPER', '']}>
          {taxes.map(t => (
            <TaxRow key={t.id} t={t} set={set(t.id)} />
          ))}
        </Table>
      )}
    </>
  )
}

/** What the taxes come to, for the one who approves */
export function TaxList({ taxes, currency }: { taxes: Tax[]; currency: string }) {
  if (!taxes.length) return <Hint>No taxes beside the duty were entered.</Hint>
  return (
    <Table heads={['TAX', 'WORKED OUT ON', 'RATE %', 'AMOUNT', 'LAW OR PAPER']}>
      {taxes.map(t => (
        <tr key={t.place}>
          <Td>
            <Word>{labelIn(TAX_TYPES, t.tax_type)}</Word>
          </Td>
          <Td>
            <Word>{labelIn(TAX_BASES, t.base)}</Word> <Value>{amount(t.base_amount)}</Value>
          </Td>
          <Td style={num}>
            <Value>{t.rate_pct}</Value>
          </Td>
          <Td style={{ ...num, color: C.text }}>
            <Value>
              {amount(t.amount)} {currency}
            </Value>
          </Td>
          <Td>
            <Value>{t.paper}</Value>
          </Td>
        </tr>
      ))}
    </Table>
  )
}
