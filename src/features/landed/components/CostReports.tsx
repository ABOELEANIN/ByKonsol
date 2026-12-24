import { useRef, useState } from 'react'
import { PrintButton } from '@/features/documents/print'
import { downloadCsv } from '@/shared/lib/download'
import { Badge, Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { Card, grid, Hint, num, Table, Value, Word } from '@/shared/ui/register'
import { useCostReport } from '../hooks/useCostReport'
import { money } from '../lib/landed'
import { GROUPS, groups, open, reportFile, type CostReport, type Group, type GroupBy, type Open } from '../lib/report'

const HEADS = [
  ...['VALUE OF THE GOODS', 'LOGISTICS COST', '% OF THE VALUE', 'LANDED COST', 'BUDGET', 'ABOVE THE BUDGET'],
  ...['PER KG', 'PER CUBIC METRE', 'PER CONTAINER', 'PER TEU'],
]
function Numbers({ g }: { g: Group }) {
  return [g.goods, g.cost, g.share, g.total, g.budget, g.over, g.perKg, g.perM3, g.perBox, g.perTeu].map((n, i) => (
    <Td key={i} style={{ ...num, color: C.text }}>
      <Value>{money(n)}</Value>
    </Td>
  ))
}

function OpenRow({ o }: { o: Open }) {
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Value>{o.consignment}</Value>
      </Td>
      <Td style={num}>
        <Value>{o.accrued ? money(o.accrued) : '—'}</Value>
      </Td>
      <Td style={num}>
        <Value>{money(o.over)}</Value>
      </Td>
      <Td>{o.none && <Badge color={C.orange}>No costs yet</Badge>}</Td>
    </tr>
  )
}

function Tables({ r, by }: { r: CostReport; by: GroupBy }) {
  const { rows, all } = groups(r.lots, by)
  const waiting = open(r.lots)
  const head = GROUPS.find(g => g.value === by)?.label || ''
  return (
    <>
      <p style={{ padding: '0 16px', color: C.sec, fontSize: 13 }}>
        <Word>From</Word> <Value>{r.from}</Value> · <Word>To</Word> <Value>{r.to}</Value> · <Value>{r.currency}</Value>
      </p>
      <Table heads={[head, 'LINES OF GOODS', ...HEADS]}>
        {rows.map(g => (
          <tr key={g.name ?? ''}>
            <Td style={{ color: C.text }}>{g.name ? <Value>{g.name}</Value> : <Word>Not known</Word>}</Td>
            <Td style={num}>
              <Value>{g.lots}</Value>
            </Td>
            <Numbers g={g} />
          </tr>
        ))}
        <tr style={{ fontWeight: 700 }}>
          <Td style={{ color: C.text }}>
            <Word>Total</Word>
          </Td>
          <Td style={num}>
            <Value>{all.lots}</Value>
          </Td>
          <Numbers g={all} />
        </tr>
      </Table>
      {waiting.length > 0 && (
        <Table heads={['CONSIGNMENT', 'OWED, NO INVOICE', 'ABOVE THE BUDGET', '']}>
          {waiting.map(o => (
            <OpenRow key={o.consignment} o={o} />
          ))}
        </Table>
      )}
      <div style={{ padding: '0 16px 14px' }}>
        <Hint>
          Logistics cost is what was entered as a cost of the goods or of the period, without duty and without taxes
          that come back. A field stays empty while the weight, volume or containers of one of the lots are not known.
        </Hint>
      </div>
    </>
  )
}

/** What logistics cost between two days, by supplier, origin, Incoterm and so on */
export function CostReports({ flash }: { flash: (msg: string, ok?: boolean) => void }) {
  const area = useRef<HTMLDivElement>(null)
  const [by, setBy] = useState<GroupBy>('supplier')
  const { days, set, report, busy, show } = useCostReport(flash)
  const some = report && report.lots.length > 0
  return (
    <Card
      title="LANDED COST"
      right={
        some && (
          <div style={{ display: 'flex', gap: 6 }}>
            <PrintButton area={area} title="Landed cost" flash={flash} />
            <Btn small variant="ghost" onClick={() => downloadCsv('landed-cost', reportFile(report))}>
              DOWNLOAD
            </Btn>
          </div>
        )
      }
    >
      <div style={{ ...grid, padding: 16, alignItems: 'end' }}>
        <Field label="FROM">
          <Input type="date" value={days.from} max={days.to} onChange={e => set({ from: e.target.value })} />
        </Field>
        <Field label="TO">
          <Input type="date" value={days.to} min={days.from} onChange={e => set({ to: e.target.value })} />
        </Field>
        <Field label="GROUP BY">
          <Select value={by} onChange={v => setBy(v as GroupBy)} options={GROUPS} />
        </Field>
        <div>
          <Btn disabled={busy || !days.from || !days.to} onClick={() => void show()}>
            SHOW
          </Btn>
        </div>
      </div>
      {report && !some && <Empty>No goods were received between these days.</Empty>}
      {some && (
        <div ref={area} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Tables r={report} by={by} />
        </div>
      )}
    </Card>
  )
}
