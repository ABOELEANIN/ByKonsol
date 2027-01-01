import { Btn, C, Empty, Input, Td } from '@/shared/ui/kit'
import { Hint, Table, Value } from '@/shared/ui/register'
import type { QizPage } from '../hooks/useQiz'
import { breaksAt, withInvoice, type InvoiceForm } from '../lib/qiz'
import { FormWindow } from './parts'

const COLUMNS: [keyof InvoiceForm, string, string?][] = [
  ['seller', 'Seller'],
  ['buyer', 'Buyer'],
  ['invoice_no', 'Invoice'],
  ['day', 'Day', 'date'],
  ['amount', 'Amount', 'number'],
  ['currency', 'Currency'],
]

/** The invoices from the factory to the importer, one after the other, when a company in between sells the goods */
export function InvoicesWindow({ m }: { m: QizPage }) {
  const { row: f, change, close } = m.chain
  if (!f) return null
  const broken = breaksAt(f)
  const set = (at: number, part: Partial<InvoiceForm> | null) =>
    change(x => ({
      ...x,
      invoices: part
        ? x.invoices.map((i, n) => (n === at ? { ...i, ...part } : i))
        : x.invoices.filter((_, n) => n !== at),
    }))
  return (
    <FormWindow title={`INVOICES · ${f.title}`} busy={m.busy} close={close} save={() => m.saveInvoices(f)}>
      <Hint>
        Begin with the invoice of the factory and end with the one to the importer. Whoever buys on one invoice sells on
        the next.
      </Hint>
      {broken.length > 0 && (
        <div style={{ color: C.red, fontSize: 13, margin: '8px 0' }}>
          {`The seller of these invoices did not buy the goods before: ${broken.join(', ')}`}
        </div>
      )}
      {f.invoices.length === 0 ? (
        <Empty>No invoices yet.</Empty>
      ) : (
        <Table heads={['', 'SELLER', 'BUYER', 'INVOICE', 'DAY', 'AMOUNT', 'CURRENCY', '']}>
          {f.invoices.map((x, n) => (
            <tr key={n}>
              <Td>
                <Value>{n + 1}</Value>
              </Td>
              {COLUMNS.map(([k, name, type]) => (
                <Td key={k}>
                  <Input
                    aria-label={name}
                    type={type}
                    step="any"
                    maxLength={k === 'currency' ? 3 : 200}
                    value={x[k]}
                    onChange={e => set(n, { [k]: k === 'currency' ? e.target.value.toUpperCase() : e.target.value })}
                    style={{ minWidth: k === 'currency' ? 70 : 130 }}
                  />
                </Td>
              ))}
              <Td>
                <Btn small variant="ghost" color={C.red} onClick={() => set(n, null)}>
                  REMOVE
                </Btn>
              </Td>
            </tr>
          ))}
        </Table>
      )}
      <div style={{ marginTop: 10 }}>
        <Btn small variant="ghost" disabled={f.invoices.length >= 20} onClick={() => change(withInvoice)}>
          + INVOICE
        </Btn>
      </div>
    </FormWindow>
  )
}
