import { labelIn, Part } from '@/features/industrial/parts'
import { money } from '@/features/obligations/parts'
import { C, Td } from '@/shared/ui/kit'
import { Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import { NOTICES, type Adjustment } from '../lib/adjustments'
import { fits } from '../lib/books'

/** Every message to Finance, also one that did not go out */
export function Notices({ a }: { a: Adjustment }) {
  if (!a.notices.length) return null
  return (
    <Part title="MESSAGES TO FINANCE">
      <Table heads={['DAY', 'MESSAGE', 'TO']}>
        {a.notices.map(n => (
          <tr key={n.nr}>
            <Td style={nowrap}>
              <Value>{n.sent_on}</Value>
            </Td>
            <Td>
              <Word>{labelIn(NOTICES, n.kind)}</Word>
            </Td>
            <Td>
              {n.error ? (
                <span style={{ color: C.red }}>
                  <Word>{n.error}</Word>
                </span>
              ) : (
                <Value>{n.people ?? ''}</Value>
              )}
            </Td>
          </tr>
        ))}
      </Table>
    </Part>
  )
}

/** The adjustment beside its entry in the books, from the day somebody wrote down its number */
export function InTheBooks({ a }: { a: Adjustment }) {
  if (!['POSTED', 'RECONCILED', 'CLOSED'].includes(a.status)) return null
  return (
    <Part title="IN THE BOOKS">
      <Table heads={['ADJUSTMENT', 'ENTRY', 'IN THE BOOKS']}>
        <tr>
          <Td style={nowrap}>
            <Value>{`${money(a.books_total)} ${a.currency}`}</Value>
          </Td>
          <Td>
            <Value>{a.books ? `${a.books.entry_no} · ${a.books.booked_on}` : '—'}</Value>
          </Td>
          <Td style={{ ...nowrap, color: fits(a) ? C.green : C.amber }}>
            <Value>{a.books ? `${money(a.books.total)} ${a.books.currency}` : '—'}</Value>
          </Td>
        </tr>
      </Table>
      {!fits(a) && (
        <Hint>
          The number of the entry was typed. It counts as checked only when a file of the accounting program shows the
          same amount.
        </Hint>
      )}
    </Part>
  )
}
