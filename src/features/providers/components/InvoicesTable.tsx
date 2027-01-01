import Link from '@/shared/lib/nav'
import { C, Empty, Td } from '@/shared/ui/kit'
import { nowrap, Table, Value, Word } from '@/shared/ui/register'
import { PAPERS, stateOf, type InvoiceRow, type PaperKind } from '../lib/provider'
import { link } from './JobsTab'
import { Data, Money, Said } from './parts'

const NAMES = { provider: 'CUSTOMER', customer: 'SERVICE PROVIDER' }
type Props = { rows: InvoiceRow[]; side: 'provider' | 'customer'; kind?: PaperKind }
/** The invoices or claim requests of a service provider, or the ones that came to a customer */
export function InvoicesTable({ rows, side, kind = 'INVOICE' }: Props) {
  const w = PAPERS[kind]
  const base = side === 'provider' ? w.path : w.bills
  if (!rows.length) return <Empty>{w.none}</Empty>
  return (
    <Table
      list={`${side}-${kind === 'CLAIM' ? 'claim-requests' : 'invoices'}`}
      heads={[w.one, NAMES[side], 'SHIPMENTS', 'DAY', 'TO PAY UNTIL', 'STATE', 'TOTAL', 'PAID', 'STILL OPEN']}
    >
      {rows.map(i => (
        <tr key={i.id}>
          <Td style={nowrap}>
            <Link href={`${base}/${i.id}`} style={link}>
              {i.no ? <Value>{i.no}</Value> : <Word>Draft</Word>}
            </Link>
          </Td>
          <Data>{side === 'provider' ? i.customer : i.provider}</Data>
          <Td>
            <Value>{[...new Set(i.jobs.map(j => j.ref))].join(', ') || '—'}</Value>
          </Td>
          <Data>{i.issued}</Data>
          <Data color={i.late ? C.red : undefined}>{i.due}</Data>
          <Td>
            <Said of={stateOf(i)} />
          </Td>
          <Money of={i.total} currency={i.currency} />
          <Money of={i.paid} currency={i.currency} />
          <Money
            of={i.status === 'DRAFT' || i.status === 'CANCELLED' ? 0 : i.total - i.paid}
            currency={i.currency}
            color={i.late ? C.red : undefined}
          />
        </tr>
      ))}
    </Table>
  )
}
