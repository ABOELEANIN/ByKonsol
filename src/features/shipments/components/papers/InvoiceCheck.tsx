import { Badge, Btn, C, Td } from '@/shared/ui/kit'
import { num, Table, Value, Word } from '@/shared/ui/register'
import { lineName, qty, type Picked } from '../../lib/goods'
import { changes, compare, withInvoice, type Compared, type InvoiceRow, type Result } from '../../lib/readPapers'

const RESULT: Record<Result, [string, string]> = {
  IS_SAME: ['The same', C.green],
  HAS_MORE: ['The invoice has more', C.amber],
  HAS_LESS: ['The invoice has less', C.amber],
  NOT_FREE: ['More than is free on the order', C.red],
  UNIT: ['Another unit: compare it yourself', C.amber],
  NOT_INVOICED: ['Not on the invoice', C.amber],
  NOT_ENTERED: ['On the invoice, not entered', C.amber],
  NO_ORDER: ['Not found on an order', C.red],
}

function Row({ c }: { c: Compared }) {
  const [text, color] = RESULT[c.result]
  return (
    <tr>
      <Td>
        <Value>{c.line ? lineName(c.line) : c.name || '—'}</Value>
      </Td>
      <Td style={num}>
        <Value>{c.invoiced.map(i => `${qty(i.qty)} ${i.uom}`).join(' + ') || '—'}</Value>
      </Td>
      <Td style={num}>
        <Value>{c.line && c.entered !== null ? `${qty(c.entered)} ${c.line.uom}` : '—'}</Value>
      </Td>
      <Td style={num}>
        <Value>{c.line ? `${qty(c.line.approved)} ${c.line.uom}` : '—'}</Value>
      </Td>
      <Td style={num}>
        <Value>{c.line ? `${qty(c.line.available)} ${c.line.uom}` : '—'}</Value>
      </Td>
      <Td>
        <Badge color={color}>{text}</Badge>
      </Td>
    </tr>
  )
}

type Props = { rows: InvoiceRow[]; goods: Picked[]; setGoods: (goods: Picked[]) => void }
/** The invoice, the entered quantities and the purchase order side by side; it follows every change of a quantity */
export function InvoiceCheck({ rows, goods, setGoods }: Props) {
  const compared = compare(rows, goods)
  const open = compared.filter(c => c.result !== 'IS_SAME').length
  const next = withInvoice(compared, goods)
  return (
    <div style={{ display: 'grid', gap: 8, minWidth: 0 }}>
      <div role="status" style={{ color: open ? C.amber : C.green, fontWeight: 700 }}>
        {open ? (
          <Word>{`Differences between the invoice and the entered goods: ${open}`}</Word>
        ) : (
          <Word>The invoice and the entered quantities are the same.</Word>
        )}
      </div>
      <Table heads={['GOODS', 'INVOICE', 'ENTERED', 'ORDERED', 'STILL FREE', 'RESULT']}>
        {compared.map(c => (
          <Row key={c.key} c={c} />
        ))}
      </Table>
      {changes(next, goods) && (
        <div>
          <Btn small variant="ghost" onClick={() => setGoods(next)}>
            TAKE THE QUANTITIES OF THE INVOICE
          </Btn>
        </div>
      )}
    </div>
  )
}
