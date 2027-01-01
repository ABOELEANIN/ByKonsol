import { Fields, type Values } from '@/features/customs/fields'
import { labelIn, qty } from '@/features/industrial/parts'
import { Badge, Btn, C, Empty, Td } from '@/shared/ui/kit'
import { Fold } from '@/shared/ui/Fold'
import { PaperList } from '@/shared/ui/PaperList'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, num, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Bonded } from '../hooks/useBonded'
import {
  decideFields,
  decideForm,
  DECISIONS,
  gapOf,
  newCount,
  newCountFields,
  openGaps,
  PAPERS,
  type Count,
  type CountLine,
  type Home,
} from '../lib/bonded'
import { CountSheet } from './CountSheet'
import { FormWindow } from './parts'

type Props = { c: Count; m: Bonded; h: Home }

function Decision({ n, c, m, h }: Props & { n: CountLine }) {
  if (!c.closed_at || gapOf(n.book, n.found) === 0) return null
  if (!n.decision)
    return h.may_decide ? (
      <Btn small onClick={() => m.decision.open({ of: n, v: decideForm(n, h.today) })}>
        DECISION OF CUSTOMS
      </Btn>
    ) : (
      <span style={{ color: C.amber }}>Waits for the decision of customs</span>
    )
  return (
    <>
      <Word>{labelIn(DECISIONS, n.decision)}</Word>
      <div style={{ color: C.faint }}>
        <Value>{`${n.decision_ref} · ${n.decided_on}`}</Value>
      </div>
      {h.may_decide && <ReasonButton busy={m.busy} label="TAKE BACK" run={why => m.undecide(n.id, why)} />}
    </>
  )
}

function Line(p: Props & { n: CountLine }) {
  const { n } = p
  const gap = gapOf(n.book, n.found)
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Typed>{n.description}</Typed>
        <div style={{ color: C.faint }}>
          {n.lot_id ? (
            <Value>{[n.shipment, n.item_code].filter(Boolean).join(' · ')}</Value>
          ) : (
            <Word>No customs file names these goods</Word>
          )}
        </div>
      </Td>
      <Td style={num}>
        <Value>{`${qty(n.book ?? 0)} ${n.uom}`}</Value>
      </Td>
      <Td style={num}>
        <Value>{n.found === null ? '—' : qty(n.found)}</Value>
      </Td>
      <Td style={{ ...num, color: gap ? C.red : undefined }}>
        <Value>{gap === null ? '—' : qty(gap)}</Value>
      </Td>
      <Td>
        <Typed>{n.reason}</Typed>
      </Td>
      <Td>
        <Decision {...p} />
      </Td>
    </tr>
  )
}

const State = ({ c }: { c: Count }) => {
  const gaps = openGaps(c)
  if (!c.closed_at) return <Badge color={C.amber}>Open count</Badge>
  if (gaps) return <Badge color={C.red}>{`Differences without a decision: ${gaps}`}</Badge>
  return <Badge color={C.green}>Closed</Badge>
}

const Row = (p: Props) => {
  const { c, m, h } = p
  return (
    <Fold
      start={!c.closed_at || openGaps(c) > 0}
      line={
        <>
          <strong style={{ color: C.text }}>
            <Typed>{c.warehouse}</Typed>
          </strong>
          <Value>{c.counted_on}</Value>
          <State c={c} />
          <Typed>{c.note}</Typed>
          <Value>{c.by}</Value>
        </>
      }
    >
      {!c.closed_at && h.may && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Btn small onClick={() => m.openSheet(c)}>
            ENTER WHAT WAS FOUND
          </Btn>
          <Btn small variant="ghost" disabled={m.busy} onClick={() => void m.deleteCount(c)}>
            DELETE THE COUNT
          </Btn>
        </div>
      )}
      <Table heads={['GOODS', 'IN THE BOOKS', 'FOUND', 'DIFFERENCE', 'REASON', 'DECISION OF CUSTOMS']}>
        {c.lines.map(n => (
          <Line key={n.id} {...p} n={n} />
        ))}
      </Table>
      <PaperList
        papers={c.papers}
        kinds={PAPERS}
        label="Paper of the count"
        empty="No papers yet. The signed list of the count is needed before it is closed."
        closed={!h.may}
        work={m.papers('WAREHOUSE_COUNT', c.id)}
      />
    </Fold>
  )
}

function Windows({ m, h }: { m: Bonded; h: Home }) {
  const fresh = m.count.row
  const d = m.decision.row
  return (
    <>
      {fresh && (
        <FormWindow title="NEW COUNT" busy={m.busy} close={m.count.close} save={() => m.startCount(fresh)}>
          <Hint>
            The list takes the goods that were in the warehouse on that day, with the quantities of the books.
          </Hint>
          <Fields
            specs={newCountFields(h)}
            values={fresh}
            set={(part: Values) => m.count.change(x => ({ ...x, ...part }))}
          />
        </FormWindow>
      )}
      {d && (
        <FormWindow title="DECISION OF CUSTOMS" busy={m.busy} close={m.decision.close} save={() => m.decide(d.v)}>
          <Hint>Missing goods leave the books of their customs file with the same paper.</Hint>
          <Fields
            specs={decideFields(d.of)}
            values={d.v}
            set={(part: Values) => m.decision.change(x => ({ ...x, v: { ...x.v, ...part } }))}
          />
        </FormWindow>
      )}
      <CountSheet m={m} h={h} />
    </>
  )
}

/** What lies in a warehouse beside what the books say, and what customs decided about the difference */
export const Counts = ({ m, h }: { m: Bonded; h: Home }) => (
  <Card
    title="COUNTS"
    right={
      h.may && (
        <Btn small disabled={!h.warehouses.length} onClick={() => m.count.open(newCount(h))}>
          + COUNT
        </Btn>
      )
    }
  >
    <div style={{ padding: '10px 14px' }}>
      <Hint>
        A count is closed with the signed list. Customs decides about every difference; until then it stays in OPEN
        STEPS.
      </Hint>
    </div>
    {h.counts.length ? h.counts.map(c => <Row key={c.id} {...{ c, m, h }} />) : <Empty>No count yet.</Empty>}
    <Windows m={m} h={h} />
  </Card>
)
