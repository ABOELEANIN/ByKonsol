import { Money } from '@/features/obligations/parts'
import { downloadCsv } from '@/shared/lib/download'
import { Badge, Btn, C, Empty, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, nowrap, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useBooks'
import { CAUSES, ENTRY_STATES, forTheBooks, MISFITS, nameIn, pending, type Difference, type Entry } from '../lib/books'

/** What made it, and where */
function Cause({ of }: { of: Difference | Entry }) {
  return (
    <>
      <Td style={nowrap}>
        <Value>{of.happened_on}</Value>
      </Td>
      <Td>
        <Value>{`${of.settlement_no} · ${of.reference}`}</Value>
        <div style={{ color: C.faint, fontSize: 12 }}>
          <Word>{nameIn(CAUSES, of.kind)}</Word>
        </div>
      </Td>
      <Td style={nowrap}>
        <Value>{`${of.source_amount.toFixed(2)} ${of.source_currency}`}</Value>
        <div style={{ color: C.faint, fontSize: 12 }}>
          <Value>{`${of.rate_books} → ${of.rate_then ?? '—'}`}</Value>
        </div>
      </Td>
      <Money n={of.amount} />
      <Td>
        <Value>{of.currency}</Value>
      </Td>
    </>
  )
}

function Found({ m, d }: { m: Loaded; d: Difference }) {
  const why = pending(d)
  return (
    <tr>
      <Cause of={d} />
      <Td>
        {why ? (
          <Word>{why}</Word>
        ) : (
          <Btn small disabled={m.busy} onClick={() => void m.book(d)}>
            PREPARE THE ENTRY
          </Btn>
        )}
      </Td>
    </tr>
  )
}

function Steps({ m, e }: { m: Loaded; e: Entry }) {
  const back = !e.reverses_id && !e.taken_back && ['APPROVED', 'POSTED', 'RECONCILED'].includes(e.status)
  const post = () => m.posting.open({ id: e.id, reference: '', note: '' })
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {e.status === 'PREPARED' && (
        <>
          <Btn small disabled={m.busy} onClick={() => void m.entryStep(e.id, 'APPROVE')}>
            APPROVE
          </Btn>
          <ReasonButton busy={m.busy} label="WITHDRAW" run={note => m.entryStep(e.id, 'WITHDRAW', note)} />
        </>
      )}
      {e.status === 'APPROVED' && (
        <Btn small disabled={m.busy} onClick={post}>
          WRITTEN IN THE BOOKS
        </Btn>
      )}
      {e.status === 'POSTED' && (
        <>
          <Btn small disabled={m.busy} onClick={() => void m.entryStep(e.id, 'RECONCILED')}>
            CHECKED AGAINST THE BOOKS
          </Btn>
          <Btn small variant="ghost" disabled={m.busy} onClick={post}>
            ANOTHER ENTRY IN THE BOOKS
          </Btn>
        </>
      )}
      {back && <ReasonButton busy={m.busy} label="TAKE BACK" run={note => m.entryStep(e.id, 'REVERSE', note)} />}
    </div>
  )
}

function State({ e }: { e: Entry }) {
  const good = e.status === 'RECONCILED' && !e.changed
  return (
    <Td>
      <Badge color={e.status === 'WITHDRAWN' ? C.red : good ? C.green : C.amber}>
        {nameIn(ENTRY_STATES, e.status)}
      </Badge>
      {e.reverses_id && <Word>Takes an earlier entry back</Word>}
      {e.taken_back && <Word>Taken back</Word>}
      {e.changed && (
        <div style={{ color: C.red, fontSize: 12 }}>
          <Word>The difference has changed since: withdraw this entry or take it back</Word>
        </div>
      )}
      {e.status === 'POSTED' && e.misfit && (
        <div style={{ color: C.amber, fontSize: 12 }}>
          <Word>{MISFITS[e.misfit] ?? e.misfit}</Word>
        </div>
      )}
      <div style={{ color: C.faint, fontSize: 12 }}>
        <Typed>{[e.by, e.decider, e.note].filter(Boolean).join(' · ')}</Typed>
      </div>
    </Td>
  )
}

function Booked({ m, e }: { m: Loaded; e: Entry }) {
  return (
    <tr>
      <Cause of={e} />
      <Td>
        <Value>{`${e.debit_account} / ${e.credit_account}`}</Value>
      </Td>
      <Td style={nowrap}>
        <Value>{e.booked_on}</Value>
        <div style={{ color: C.faint, fontSize: 12 }}>
          <Value>{e.entry_no ?? ''}</Value>
        </div>
      </Td>
      <State e={e} />
      <Td>
        <Steps m={m} e={e} />
      </Td>
    </tr>
  )
}

const HEADS = ['DAY', 'SETTLEMENT', 'OF CUSTOMS', 'DIFFERENCE', 'CURRENCY']

/** What the exchange rate made of a settlement, and its entry in the books. The landed cost is not touched by it. */
export function DifferencesTab({ m }: { m: Loaded }) {
  const { differences, entries } = m.home
  const ready = forTheBooks(entries)
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <Card title="EXCHANGE DIFFERENCES">
        <div style={{ padding: '10px 14px' }}>
          <Hint>
            They come from the exchange rate, not from customs. Above 0 it is a loss, below 0 a gain. Each one is booked
            once, under the rule of Finance of its day.
          </Hint>
        </div>
        {!differences.length ? (
          <Empty>No settlement in another currency than the books.</Empty>
        ) : (
          <Table list="fx-differences" heads={[...HEADS, 'NEXT STEP']}>
            {differences.map(d => (
              <Found key={`${d.settlement_id} ${d.source}`} m={m} d={d} />
            ))}
          </Table>
        )}
      </Card>
      <Card
        title="THEIR ENTRIES IN THE BOOKS"
        right={
          ready.length > 0 && (
            <Btn small variant="ghost" onClick={() => void downloadCsv('exchange-differences', ready)}>
              DOWNLOAD FOR THE ACCOUNTING PROGRAM
            </Btn>
          )
        }
      >
        {!entries.length ? (
          <Empty>No entries yet.</Empty>
        ) : (
          <Table list="fx-entries" heads={[...HEADS, 'DEBIT / CREDIT', 'DAY IN THE BOOKS', 'STATUS', '']}>
            {entries.map(e => (
              <Booked key={e.id} m={m} e={e} />
            ))}
          </Table>
        )}
      </Card>
    </div>
  )
}
