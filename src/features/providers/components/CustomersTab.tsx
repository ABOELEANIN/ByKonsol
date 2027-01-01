import Link from '@/shared/lib/nav'
import { Empty, Td } from '@/shared/ui/kit'
import { Card, nowrap, num, Table, Value } from '@/shared/ui/register'
import { customersOf, type Home } from '../lib/provider'
import { link } from './JobsTab'
import { Data } from './parts'

/** Who gives the work: every customer with its jobs and, for those who may see money, what it owes */
export function CustomersTab({ home }: { home: Home }) {
  const rows = customersOf(home)
  const heads = ['CUSTOMER', 'JOBS IN WORK', 'FINISHED JOBS']
  return (
    <Card title="CUSTOMERS">
      {rows.length ? (
        <Table list="provider-customers" heads={home.money ? [...heads, 'STILL OPEN', 'PAID', ''] : heads}>
          {rows.map(c => (
            <tr key={c.id}>
              <Data>{c.name}</Data>
              <Td style={num}>
                <Value>{c.open}</Value>
              </Td>
              <Td style={num}>
                <Value>{c.done}</Value>
              </Td>
              {home.money && (
                <>
                  <Data>{c.owed.join(' · ')}</Data>
                  <Data>{c.paid.join(' · ')}</Data>
                  <Td style={nowrap}>
                    <Link href={`/provider/invoices/new?customer=${c.id}`} style={link}>
                      + NEW INVOICE
                    </Link>
                  </Td>
                </>
              )}
            </tr>
          ))}
        </Table>
      ) : (
        <Empty>No customers yet</Empty>
      )}
    </Card>
  )
}
