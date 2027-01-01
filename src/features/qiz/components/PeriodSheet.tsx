import { useState } from 'react'
import { downloadCsv } from '@/shared/lib/download'
import { Btn, C, Empty, Input, Td } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, nowrap, num, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { QizPage } from '../hooks/useQiz'
import {
  CONTENTS,
  answered,
  chainForm,
  ENTRY_STATES,
  entryForm,
  labelIn,
  METHODS,
  missingWords,
  periodAgain,
  ruleName,
  statement,
  STATES,
  TOPICS,
  type Entry,
  type Period,
} from '../lib/qiz'
import { State } from './parts'
import { Questions } from './Questions'

const money = (n: number | null) =>
  n === null ? '—' : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Each rule by itself: the share, what is needed for it, and how much is over or missing */
function Results({ p }: { p: Period }) {
  const r = p.result
  return (
    <>
      {r.exports_outside > 0 && (
        <div style={{ color: C.red, fontSize: 13, padding: '10px 14px 0' }}>
          Exports lie outside the days on which the factory was qualified.
        </div>
      )}
      <Table
        heads={['RULE', 'AT LEAST', 'SHARE', 'COUNTED', 'NEEDED', 'OVER OR MISSING', 'WITHOUT EVIDENCE', 'RESULT']}
      >
        {r.rules.map(x => (
          <tr key={x.rule_code}>
            <Td style={{ color: C.text }}>{ruleName(x.rule_code)}</Td>
            <Td style={num}>
              <Value>{x.min_pct} %</Value>
            </Td>
            <Td style={num}>
              <Value>{x.share === null ? '—' : `${x.share} %`}</Value>
            </Td>
            {[x.counted, x.needed, x.difference, x.open].map((n, i) => (
              <Td key={i} style={{ ...num, color: n !== null && n < 0 ? C.red : C.sec }}>
                <Value>{money(n)}</Value>
              </Td>
            ))}
            <Td>
              <State state={x.state} label={labelIn(STATES, x.state)} />
            </Td>
          </tr>
        ))}
      </Table>
      {r.rules.length === 0 && <Empty>No rule holds on the last day of this period.</Empty>}
    </>
  )
}

type RowProps = { e: Entry; p: Period; edit?: () => void; ask: () => void; chain?: () => void }
function Row({ e, p, edit, ask, chain }: RowProps) {
  return (
    <tr>
      <Td style={nowrap}>
        <Value>{e.day}</Value>
      </Td>
      <Td style={{ color: C.text }}>{e.kind === 'EXPORT' ? 'Export' : labelIn(CONTENTS, e.content)}</Td>
      <Td>
        <Value>
          {e.partner} · {e.document_ref}
        </Value>
      </Td>
      <Td style={num}>
        <Value>{money(e.value)}</Value>
        {e.currency !== p.currency && (
          <div style={{ color: C.faint, fontSize: 12 }}>
            <Value>
              {money(e.amount)} {e.currency}
            </Value>
          </div>
        )}
      </Td>
      <Td>
        <State state={e.state} label={labelIn(ENTRY_STATES, e.state)} />
      </Td>
      <Td>
        {missingWords(e).map(w => (
          <div key={w}>{w}</div>
        ))}
      </Td>
      <Td>
        {e.kind === 'EXPORT' && (
          <Btn small variant="ghost" onClick={ask}>
            {`QUESTIONS ${answered(e)}/${TOPICS.length}`}
          </Btn>
        )}
        {chain && (
          <Btn small variant="ghost" onClick={chain}>
            {`INVOICES ${e.invoices?.length ?? 0}`}
          </Btn>
        )}
        {edit && (
          <Btn small variant="ghost" onClick={edit}>
            EDIT
          </Btn>
        )}
      </Td>
    </tr>
  )
}

/** Another person closes the period; one that fails needs a word on what is done about it */
function Closing({ m, p }: { m: QizPage; p: Period }) {
  const [note, setNote] = useState('')
  const fails = !['MET', 'CONDITIONAL'].includes(p.result.state)
  if (p.status === 'CLOSED')
    return <ReasonButton label="OPEN AGAIN" busy={m.busy} run={why => m.reopenPeriod(p.id, why)} />
  if (p.days_left >= 0) return <Hint>The period can be closed after its last day.</Hint>
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
      {fails && (
        <Input
          aria-label="What is done about it"
          placeholder="What is done about it"
          value={note}
          maxLength={1000}
          onChange={e => setNote(e.target.value)}
          style={{ minWidth: 220 }}
        />
      )}
      <Btn small disabled={m.busy || (fails && !note.trim())} onClick={() => m.closePeriod(p.id, note)}>
        CLOSE PERIOD
      </Btn>
      <Hint>Another person than the one who entered it closes the period.</Hint>
    </div>
  )
}

/** What the shares are taken of, with the cost of production and its paper when it is that */
const Basis = ({ p }: { p: Period }) => (
  <div style={{ padding: '10px 14px 0', color: C.sec, fontSize: 13 }}>
    <Word>{labelIn(METHODS, p.method)}</Word>
    {p.production_cost !== null && (
      <Value>{` · ${money(p.production_cost)} ${p.currency} · ${p.production_cost_ref ?? ''}`}</Value>
    )}
  </div>
)

/** One period: its result, its entries, and closing it */
export function PeriodSheet({ m, p }: { m: QizPage; p: Period }) {
  const entries = m.entries
  const open = p.status === 'OPEN' && !!m.home?.on
  const file = () => downloadCsv(`qualified-zone-${p.last_day}`, statement(p, entries ?? []))
  return (
    <>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
        <Btn small variant="ghost" onClick={() => m.show('')}>
          ALL PERIODS
        </Btn>
        <strong style={{ color: C.text, fontSize: 14 }}>
          <Value>
            {p.facility} · {p.first_day} – {p.last_day} · {p.currency}
          </Value>
        </strong>
        <State state={p.result.state} label={labelIn(STATES, p.result.state)} />
      </div>
      <Card
        title="RESULT"
        right={
          <span style={{ display: 'flex', gap: 8 }}>
            {open && (
              <Btn small variant="ghost" onClick={() => m.period.open(periodAgain(p))}>
                EDIT PERIOD
              </Btn>
            )}
            <Btn small variant="ghost" disabled={!entries} onClick={file}>
              DOWNLOAD
            </Btn>
          </span>
        }
      >
        <Basis p={p} />
        <Results p={p} />
        <div style={{ padding: '10px 14px' }}>
          <Closing m={m} p={p} />
          {p.note && (
            <div style={{ whiteSpace: 'pre-line', color: C.sec, fontSize: 13, marginTop: 8 }}>
              <Typed>{p.note}</Typed>
            </div>
          )}
        </div>
      </Card>
      <Card
        title="EXPORTS AND CONTENT"
        right={
          open && (
            <span style={{ display: 'flex', gap: 8 }}>
              <Btn small onClick={() => m.entry.open(entryForm(p, 'EXPORT'))}>
                + EXPORT
              </Btn>
              <Btn small onClick={() => m.entry.open(entryForm(p, 'INPUT'))}>
                + CONTENT
              </Btn>
            </span>
          )
        }
      >
        {!entries ? (
          <Waiting why={m.entriesWhy} again={() => m.loadEntries(p.id)} />
        ) : entries.length === 0 ? (
          <Empty>Nothing entered yet.</Empty>
        ) : (
          <Table
            list="period-entries"
            ownFile
            heads={['DAY', 'WHAT', 'WHO AND INVOICE', 'VALUE', 'STATE', 'STILL MISSING', '']}
          >
            {entries.map(e => (
              <Row
                key={e.id}
                e={e}
                p={p}
                ask={() => m.ask(e.id)}
                chain={open && e.kind === 'EXPORT' ? () => m.chain.open(chainForm(e)) : undefined}
                edit={open ? () => m.entry.open(entryForm(p, e.kind, e)) : undefined}
              />
            ))}
          </Table>
        )}
      </Card>
      {m.asked && <Questions m={m} e={m.asked} open={open} />}
    </>
  )
}
