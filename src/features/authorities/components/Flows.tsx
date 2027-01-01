import Link from '@/shared/lib/nav'
import { Btn, C, Empty, Td } from '@/shared/ui/kit'
import { Card, Hint, nowrap, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useAuthorities'
import { DAYS, type Flow, groupsOf, type Group, startForm, WHY } from '../lib/authorities'
import { Goods, Quantity, Small, StatusBadge } from './parts'

const Shipment = ({ id, name }: { id: string; name: string }) => (
  <Td style={nowrap}>
    <Link href={`/shipments/${id}?tab=APPROVALS`} style={{ color: C.blue, fontSize: 12 }}>
      <Value>{name}</Value>
    </Link>
  </Td>
)

const FlowRow = ({ f, show }: { f: Flow; show: () => void }) => (
  <tr>
    <Shipment id={f.shipment_id} name={f.shipment} />
    <Td>
      <Value>{f.authority}</Value>
    </Td>
    <Td>
      <Value>{f.lines.map(l => l.item ?? l.name).join(', ')}</Value>
    </Td>
    <Td>
      <StatusBadge {...f} />
    </Td>
    <Td style={nowrap}>
      <Value>{f.on}</Value>
    </Td>
    <Td>
      {f.days[0] && (
        <>
          <Value>{f.days[0].due}</Value> <Word>{DAYS[f.days[0].kind]}</Word>
        </>
      )}
    </Td>
    <Td>
      <Small press={show}>OPEN</Small>
    </Td>
  </tr>
)

/** The flows of all shipments, the newest first */
export function Flows({ m }: { m: Loaded }) {
  return (
    <Card title="INSPECTIONS AND APPROVALS">
      {m.home.cases.length === 0 ? (
        <Empty>No authority has a flow yet. The tab WAITING shows the goods that need one.</Empty>
      ) : (
        <Table
          list="authority-flows"
          heads={['SHIPMENT', 'AUTHORITY', 'GOODS', 'STATUS', 'SINCE', 'NEXT LAST DAY', '']}
        >
          {m.home.cases.map(f => (
            <FlowRow key={f.id} f={f} show={() => m.show(f.id)} />
          ))}
        </Table>
      )}
    </Card>
  )
}

const GroupRows = ({ g, open }: { g: Group; open?: () => void }) => (
  <>
    {g.rows.map((o, i) => (
      <tr key={o.line_id}>
        <Shipment id={o.shipment_id} name={o.shipment} />
        <Td>
          <Value>{o.authority}</Value>
        </Td>
        <Td>
          <Goods item={o.item} name={o.name} />
        </Td>
        <Td>
          <Value>{o.hs}</Value>
        </Td>
        <Quantity n={o.left_over} uom={o.uom} />
        <Td>
          <Word>{WHY[o.why]}</Word>
          {o.goods && (
            <div style={{ color: C.faint, fontSize: 11 }}>
              <Typed>{o.goods}</Typed>
            </div>
          )}
        </Td>
        <Td>{i === 0 && open && <Small press={open}>OPEN THE FLOW</Small>}</Td>
      </tr>
    ))}
  </>
)

/** Goods without a flow: those that stop the release, and those where a person decides whether the rule means them */
export function Waiting({ m }: { m: Loaded }) {
  const groups = groupsOf(m.home.open)
  const list = (part: boolean) => groups.filter(g => g.part === part)
  const table = (name: string, rows: Group[]) => (
    <Table list={name} heads={['SHIPMENT', 'AUTHORITY', 'GOODS', 'HS CODE', 'QUANTITY', 'WHY', '']}>
      {rows.map(g => (
        <GroupRows key={g.key} g={g} open={m.home.may ? () => m.start.open(startForm(g)) : undefined} />
      ))}
    </Table>
  )
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <Card title="CUSTOMS CANNOT RELEASE THESE GOODS YET">
        {list(false).length ? table('authority-waiting', list(false)) : <Empty>Nothing waits for a flow.</Empty>}
      </Card>
      <Card title="PLEASE DECIDE: DOES THE RULE MEAN THESE GOODS?">
        <div style={{ padding: '10px 14px' }}>
          <Hint>
            The rule names only some goods of these HS codes. Open the flow when your goods are meant. When they never
            are, add the item to the tab NOT NEEDED. Nothing stops meanwhile.
          </Hint>
        </div>
        {list(true).length ? table('authority-asked', list(true)) : <Empty>Nothing to decide.</Empty>}
      </Card>
    </div>
  )
}

/** Goods that need no inspection in any shipment */
export function NotNeeded({ m, add }: { m: Loaded; add: () => void }) {
  return (
    <Card
      title="GOODS THAT NEED NO INSPECTION"
      right={
        m.home.may && (
          <Btn small onClick={add}>
            + ADD GOODS
          </Btn>
        )
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          For example an input that your own factory imports in its own name. Enter the paper that says so. It counts
          for every shipment until its last day.
        </Hint>
      </div>
      {m.home.exempt.length === 0 ? (
        <Empty>No goods are on this list.</Empty>
      ) : (
        <Table list="authority-exempt" heads={['GOODS', 'AUTHORITY', 'REASON', 'PAPER', 'VALID UNTIL', '']}>
          {m.home.exempt.map(e => (
            <tr key={e.id}>
              <Td style={{ color: C.text }}>
                <Value>{e.item}</Value>
              </Td>
              <Td>
                <Value>{e.authority}</Value>
              </Td>
              <Td>
                <Typed>{e.reason}</Typed>
              </Td>
              <Td>
                <Typed>{e.paper}</Typed>
              </Td>
              <Td style={{ ...nowrap, color: e.late ? C.red : C.sec }}>
                {e.until ? <Value>{e.until}</Value> : <Word>No last day</Word>}
              </Td>
              <Td>
                {m.home.may && (
                  <Small off={m.busy} press={() => void m.endExempt(e.id)}>
                    END
                  </Small>
                )}
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}
