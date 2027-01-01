import Link from '@/shared/lib/nav'
import { qty } from '@/features/industrial/parts'
import { Btn, C, Empty, Td } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Card, Hint, nowrap, num, Table, Typed, Value, Word } from '@/shared/ui/register'
import { useSettlement, type Settlement as M } from '../hooks/useSettlement'
import {
  canChoose,
  exportWhy,
  newDraft,
  type OpenLine,
  type SettleExport,
  type SettlementHome,
} from '../lib/settlement'
import { Applications, DraftWindow } from './Applications'
import { StepWindow } from './SettlementStep'
import { Subcontractors } from './Subcontractors'

const pad = { padding: '10px 14px' }
const Qty = ({ n, color }: { n: number; color?: string }) => (
  <Td style={{ ...num, color }}>
    <Value>{qty(n)}</Value>
  </Td>
)

function LineRow({ l }: { l: OpenLine }) {
  return (
    <tr>
      <Td style={{ ...nowrap, color: C.text }}>
        <Value>{`${l.declaration_no ?? '—'} / ${l.line_no}`}</Value>
      </Td>
      <Td>
        <Value>{l.item_code}</Value> <Typed>{l.description}</Typed>
      </Td>
      <Qty n={l.received} />
      <Qty n={l.stock} />
      <Qty n={l.outside} />
      <Qty n={l.used} />
      <Qty n={l.submitted} />
      <Qty n={l.approved} color={C.green} />
      <Qty n={l.released} />
      <Qty n={l.open} color={l.open > 0 ? C.amber : undefined} />
      <Td>
        <Value>{l.uom}</Value>
      </Td>
      <Td style={nowrap}>
        <Value>{l.last_day ?? '—'}</Value>
      </Td>
    </tr>
  )
}

/** Four quantities that are never mixed: in stock, used, submitted, released by customs */
const Lines = ({ lines }: { lines: OpenLine[] }) => (
  <Card title="OPEN BALANCE OF EACH IMPORT LINE">
    <div style={pad}>
      <Hint>
        The open balance goes down only when customs released the goods, or when they were sold in the country with
        their duty paid. What an export used stays open until then, also when the Industrial Control Authority accepted
        it.
      </Hint>
    </div>
    {lines.length ? (
      <Table
        list="tad-lines"
        heads={[
          ...['IMPORT LINE', 'GOODS', 'IMPORTED', 'IN STOCK', 'WITH A SUBCONTRACTOR', 'USED BY EXPORTS', 'SUBMITTED'],
          ...['RELEASED BY CUSTOMS', 'SOLD IN THE COUNTRY', 'OPEN BALANCE', 'UNIT', 'LAST DAY'],
        ]}
      >
        {lines.map(l => (
          <LineRow key={l.line_id} l={l} />
        ))}
      </Table>
    ) : (
      <Empty>No goods under temporary admission yet.</Empty>
    )}
  </Card>
)

function ExportRow({ e }: { e: SettleExport }) {
  const why = exportWhy(e)
  return (
    <tr>
      <Td style={{ ...nowrap, color: C.text }}>
        <Value>{e.declaration_no ?? '—'}</Value>
      </Td>
      <Td style={nowrap}>
        <Value>{e.released_on ?? '—'}</Value>
      </Td>
      <Td>
        {(e.goods ?? []).map(g => (
          <div key={g.item_code}>
            <Value>{`${g.item_code} · ${qty(g.qty)} ${g.uom ?? ''}`}</Value>
          </div>
        ))}
      </Td>
      <Td style={{ color: why ? C.amber : C.green }}>
        <Word>{why || 'Ready for an application'}</Word>
        {e.why === 'LETTER' && (
          <div>
            <Link href="/customs/ica" style={{ color: C.blue, fontSize: 12 }}>
              ENTER THE LETTER
            </Link>
          </div>
        )}
      </Td>
    </tr>
  )
}

const Exports = ({ m, h }: { m: M; h: SettlementHome }) => (
  <Card
    title="EXPORTS THAT ARE NOT SETTLED"
    right={
      h.may && (
        <Btn small disabled={!canChoose(h).length} onClick={() => m.draft.open(newDraft())}>
          + NEW APPLICATION
        </Btn>
      )
    }
  >
    {h.exports.length ? (
      <Table list="tad-exports" heads={['EXPORT DECLARATION', 'RELEASED', 'GOODS TO SETTLE', 'STATUS']}>
        {h.exports.map(e => (
          <ExportRow key={e.declaration_id} e={e} />
        ))}
      </Table>
    ) : (
      <Empty>Every export is settled.</Empty>
    )}
  </Card>
)

/** Temporary admission until customs released it */
export function Settlement({
  on,
  flash,
  after,
}: {
  on: boolean
  flash: (msg: string, ok?: boolean) => void
  after: () => void
}) {
  const m = useSettlement(flash, after)
  if (!on) return <Empty>Switch on Temporary admission in Settings to settle goods with customs.</Empty>
  if (!m.home) return <Waiting why={m.why} again={m.load} />
  const h = m.home
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <NoAnswer why={m.why} again={m.load} />
      <Lines lines={h.lines} />
      <Exports m={m} h={h} />
      <Applications m={m} h={h} />
      <Subcontractors m={m} h={h} />
      <DraftWindow m={m} h={h} />
      <StepWindow m={m} />
    </div>
  )
}
