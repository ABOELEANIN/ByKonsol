import { useState } from 'react'
import { downloadCsv } from '@/shared/lib/download'
import { Btn, C, Empty, Field, Input, Td } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Hint, num, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Zones } from '../hooks/useZones'
import { acceptedToSave } from '../lib/shortage'
import {
  countsOf,
  difference,
  labelIn,
  lineKey,
  periodFile,
  qty,
  REGIMES,
  spread,
  type Count,
  type Counts,
  type Period,
  type PeriodLine,
} from '../lib/zones'
import { FormWindow } from './parts'
import { Shortage } from './Shortage'

/** Where the book of a lot is, when it is not all in the store */
const Spread = ({ l }: { l: PeriodLine }) =>
  !spread(l) ? null : (
    <div style={{ color: C.faint, fontSize: 12, fontWeight: 400 }}>
      {(
        [
          ['IN STORE', l.in_store],
          ['IN WORK', l.in_work],
          ['IN PRODUCTS', l.in_products],
          ['SCRAP AND LOSS', l.waste],
        ] as const
      ).map(([word, n]) => (
        <div key={word}>
          <Word>{word}</Word> <Value>{qty(n)}</Value>
        </div>
      ))}
    </div>
  )

/** One lot: its book, what was counted, and why the two differ */
type LotPart = { l: PeriodLine; at: Count; free: boolean; set?: (part: Partial<Count>) => void }
function Lot({ l, at, free, set }: LotPart) {
  const gap = difference(l.book, at.counted)
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Value>{l.item_code}</Value>
        <div style={{ color: C.faint, fontSize: 12 }}>
          <Value>{l.lot_no}</Value>
        </div>
      </Td>
      {[l.opening, l.received, l.used, l.released, l.destroyed, l.book].map((n, i) => (
        <Td key={i} style={num}>
          <Value>{qty(n)}</Value>
          {i === 5 && <Spread l={l} />}
        </Td>
      ))}
      <Td style={num}>
        {set ? (
          <Input
            type="number"
            min={0}
            step="any"
            aria-label={`Counted in lot ${l.lot_no}`}
            value={at.counted}
            onChange={e => set({ counted: e.target.value })}
            style={{ width: 120 }}
          />
        ) : (
          <Value>{qty(at.counted)}</Value>
        )}
      </Td>
      <Td style={{ ...num, color: gap ? C.red : C.sec }}>
        <Value>{qty(gap)}</Value>
      </Td>
      <Td>
        {set ? (
          <Input
            aria-label={`Reason for lot ${l.lot_no}`}
            value={at.reason}
            maxLength={500}
            disabled={!gap}
            onChange={e => set({ reason: e.target.value })}
            style={{ minWidth: 140 }}
          />
        ) : (
          <Typed>{at.reason || '—'}</Typed>
        )}
        {free && <Shortage l={l} at={at} set={set} />}
      </Td>
    </tr>
  )
}

/** Closing asks for the letter of customs or the zone. It works with the counts that are saved. */
function Closing({ m, p, changed }: { m: Zones; p: Period; changed: boolean }) {
  const [reference, setReference] = useState('')
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'end', flexWrap: 'wrap', marginTop: 14 }}>
      <Field label="REFERENCE">
        <Input value={reference} maxLength={200} onChange={e => setReference(e.target.value)} />
      </Field>
      <Btn color={C.orange} disabled={m.busy || changed} onClick={() => m.closePeriod(p.id, reference)}>
        CLOSE PERIOD
      </Btn>
      <Hint>{changed ? 'Save the counts first.' : 'Another person than the one who counted closes the period.'}</Hint>
    </div>
  )
}

function Sheet({ m, p, lines }: { m: Zones; p: Period; lines: PeriodLine[] }) {
  const [counts, setCounts] = useState<Counts>(() => countsOf(lines))
  const [changed, setChanged] = useState(false)
  const open = p.status === 'OPEN'
  const set = (key: string, part: Partial<Count>) => {
    setChanged(true)
    setCounts(now => ({ ...now, [key]: { ...now[key], ...part } }))
  }
  const save = () =>
    m.saveCounts({
      ...{ id: p.id, note: p.note },
      lines: lines.map(l => {
        const at = counts[lineKey(l)]
        return { item_code: l.item_code, lot_no: l.lot_no, ...at, ...acceptedToSave(l.book, at) }
      }),
    })
  const file = () => downloadCsv(`custody-${p.regime.toLowerCase()}-${p.last_day}`, periodFile(p, lines))
  return (
    <FormWindow
      title={`${labelIn(REGIMES, p.regime)} · ${p.first_day} – ${p.last_day}`}
      busy={m.busy}
      close={m.period.close}
      save={open ? save : undefined}
      extra={
        <>
          {!open && p.last && <ReasonButton label="OPEN AGAIN" busy={m.busy} run={why => m.reopenPeriod(p.id, why)} />}
          <Btn variant="ghost" onClick={file} disabled={!lines.length}>
            DOWNLOAD
          </Btn>
        </>
      }
    >
      {lines.length === 0 ? (
        <Empty>No goods were in custody in this period.</Empty>
      ) : (
        <Table
          heads={[
            ...['GOODS AND LOT', 'OPENING', 'RECEIVED', 'USED', 'RELEASED', 'DESTROYED'],
            ...['BOOK', 'COUNTED', 'DIFFERENCE', 'REASON'],
          ]}
        >
          {lines.map(l => {
            const key = lineKey(l)
            const free = p.regime === 'FREE_ZONE'
            return <Lot key={key} l={l} at={counts[key]} free={free} set={open ? part => set(key, part) : undefined} />
          })}
        </Table>
      )}
      {p.note && (
        <div style={{ whiteSpace: 'pre-line', color: C.sec, fontSize: 13, marginTop: 12 }}>
          <Typed>{p.note}</Typed>
        </div>
      )}
      {open && <Closing m={m} p={p} changed={changed} />}
    </FormWindow>
  )
}

export function PeriodWindow({ m }: { m: Zones }) {
  const p = m.period.row
  if (!p) return null
  if (m.lines) return <Sheet key={p.id} m={m} p={p} lines={m.lines} />
  return (
    <FormWindow title={labelIn(REGIMES, p.regime)} busy={m.busy} close={m.period.close}>
      <Waiting why={m.linesWhy} again={() => m.loadLines(p.id)} />
    </FormWindow>
  )
}
