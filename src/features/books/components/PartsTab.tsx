import { useMemo, useState } from 'react'
import { Money } from '@/features/obligations/parts'
import { AMOUNTS } from '@/features/settlements/parts'
import { downloadCsv } from '@/shared/lib/download'
import { Btn, C, Empty, Td } from '@/shared/ui/kit'
import { Card, Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useBooks'
import { nameIn, PART_STATES, partKey, search, toFile, type Part } from '../lib/books'

const label = (code: string) => nameIn(AMOUNTS, code)
const colour = (state: string) => (state === 'FITS' ? C.green : state === 'DIFFERENT' ? C.red : C.sec)
const box = {
  padding: '7px 10px',
  borderRadius: 8,
  border: `1px solid ${C.border}`,
  background: C.surface,
  color: C.text,
}

function Row({ p }: { p: Part }) {
  return (
    <tr>
      <Td style={nowrap}>
        <Value>{`${p.declaration_no ?? '—'} / ${p.line_no}`}</Value>
        <div style={{ color: C.faint, fontSize: 12 }}>
          <Value>{p.adjustment_no}</Value>
        </div>
      </Td>
      <Td>
        <Word>{label(p.code)}</Word>
      </Td>
      <Td style={nowrap}>
        <Value>{`${p.source_amount.toFixed(2)} ${p.source_currency}`}</Value>
      </Td>
      <Td style={nowrap}>
        <Value>{`${p.amount.toFixed(2)} ${p.currency}`}</Value>
      </Td>
      <Td>
        <Value>{p.account ?? '—'}</Value>
      </Td>
      <Td>
        <Value>{p.entry_no ?? '—'}</Value>
      </Td>
      <Money n={p.needed} />
      <Money n={p.in_books} />
      <Td style={{ color: colour(p.state) }}>
        <Word>{nameIn(PART_STATES, p.state)}</Word>
      </Td>
    </tr>
  )
}

/** Every amount of every line of an import declaration beside its account in the books */
export function PartsTab({ m }: { m: Loaded }) {
  const [state, setState] = useState('')
  const [words, setWords] = useState('')
  const parts = useMemo(() => search(m.home.parts, state, words), [m.home.parts, state, words])
  return (
    <Card
      title="AMOUNTS AND THE BOOKS"
      right={
        <Btn
          {...{ small: true, variant: 'ghost', disabled: !parts.length }}
          onClick={() => void downloadCsv('amounts-and-the-books', toFile(parts, label))}
        >
          DOWNLOAD
        </Btn>
      }
    >
      <div style={{ padding: '10px 14px', display: 'grid', gap: 10 }}>
        <Hint>
          The original amounts stay as they were. Two amounts on one account are compared together, because the books
          show only their sum.
        </Hint>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            {...{
              style: box,
              value: words,
              'aria-label': 'Search',
              placeholder: 'Declaration, adjustment, account or entry',
            }}
            onChange={e => setWords(e.target.value)}
          />
          <select style={box} aria-label="Result" value={state} onChange={e => setState(e.target.value)}>
            <option value="">Every result</option>
            {PART_STATES.map(s => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      {!parts.length ? (
        <Empty>No amounts here.</Empty>
      ) : (
        <Table
          list="books-parts"
          heads={[
            ...['DECLARATION AND LINE', 'AMOUNT', 'OF CUSTOMS', 'FOR THE BOOKS', 'ACCOUNT', 'ENTRY'],
            ...['NEEDED ON THE ACCOUNT', 'IN THE BOOKS', 'RESULT'],
          ]}
        >
          {parts.map(p => (
            <Row key={partKey(p)} p={p} />
          ))}
        </Table>
      )}
    </Card>
  )
}
