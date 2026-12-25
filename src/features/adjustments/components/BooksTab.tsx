import { Named } from '@/features/industrial/parts'
import { Money } from '@/features/obligations/parts'
import { downloadCsv } from '@/shared/lib/download'
import { Btn, C, Empty, Td } from '@/shared/ui/kit'
import { Card, Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useAdjustments'
import type { BookRow } from '../lib/adjustments'
import { COLUMNS, toBook } from '../lib/books'

function ReadFile({ m }: { m: Loaded }) {
  return (
    <label style={{ color: C.blue, fontSize: 12, cursor: 'pointer' }}>
      {m.busy ? 'UPLOADING…' : 'READ IN A FILE OF THE BOOKS'}
      <input
        type="file"
        aria-label="File of the accounting program"
        accept=".csv,.tsv,.txt,.xlsx"
        disabled={m.busy}
        style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }}
        onChange={e => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void m.readBooks(file)
        }}
      />
    </label>
  )
}

function Entry({ e }: { e: BookRow }) {
  return (
    <tr>
      <Named code={e.entry_no} below={`${e.file} · ${e.read_on}`} />
      <Td style={nowrap}>
        <Value>{e.booked_on}</Value>
      </Td>
      <Td>
        {e.lines.map((l, i) => (
          <div key={i} style={{ fontSize: 12 }}>
            <Value>{`${l.account}: ${l.debit || `−${l.credit}`} ${l.text}`}</Value>
          </div>
        ))}
      </Td>
      <Money n={e.total} />
      <Td>
        <Value>{e.currency}</Value>
      </Td>
      <Td>{e.adjustment_no ? <Value>{e.adjustment_no}</Value> : <Word>No adjustment names it</Word>}</Td>
    </tr>
  )
}

/** The entries as the accounting program gave them. Only they prove that an adjustment is in the books. */
export function BooksTab({ m }: { m: Loaded }) {
  const { books, adjustments } = m.home
  const open = toBook(adjustments)
  return (
    <Card
      title="ENTRIES OF THE BOOKS"
      right={
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          {open.length > 0 && (
            <Btn small variant="ghost" onClick={() => void downloadCsv('to-the-books', open)}>
              DOWNLOAD FOR THE ACCOUNTING PROGRAM
            </Btn>
          )}
          <ReadFile m={m} />
        </div>
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Export the entries from the accounting program and read the file in here. An adjustment is checked against the
          books only when its entry stands in such a file with the same amount. A file can be read in again: nothing is
          doubled.
        </Hint>
        <div style={{ color: C.faint, fontSize: 12, marginTop: 6 }}>
          <Word>Headings of the file</Word>: <Value>{Object.values(COLUMNS).join(', ')}</Value>
        </div>
      </div>
      {!books.length ? (
        <Empty>No entries were read in yet.</Empty>
      ) : (
        <Table list="books" heads={['ENTRY', 'DAY', 'ACCOUNTS', 'AMOUNT', 'CURRENCY', 'ADJUSTMENT']}>
          {books.map(e => (
            <Entry key={e.entry_no} e={e} />
          ))}
        </Table>
      )}
    </Card>
  )
}
