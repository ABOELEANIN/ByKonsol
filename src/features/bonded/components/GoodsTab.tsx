import Link from '@/shared/lib/nav'
import { Fields, type Values } from '@/features/customs/fields'
import { qty } from '@/features/industrial/parts'
import { Btn, C, Empty, Td } from '@/shared/ui/kit'
import { Card, Hint, nowrap, num, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Bonded } from '../hooks/useBonded'
import { inOrder, isTransfer, placeFields, placeForm, waiting, type Goods, type Home } from '../lib/bonded'
import { FormWindow, LastDay } from './parts'

const HEADS = ['GOODS', 'SHIPMENT', 'WAREHOUSE', 'SINCE', 'QUANTITY', 'STILL THERE', 'LAST DAY', '']

const Where = ({ g, h }: { g: Goods; h: Home }) => {
  const at = h.warehouses.find(w => w.id === g.warehouse_id)?.name
  if (!at) return <span style={{ color: C.amber }}>{g.released ? 'No place yet' : 'Not released by customs yet'}</span>
  return (
    <>
      <Typed>{at}</Typed>
      <div style={{ color: C.faint }}>
        <Value>{g.spot}</Value>
      </div>
    </>
  )
}

function Row({ g, m, h }: { g: Goods; m: Bonded; h: Home }) {
  return (
    <tr style={{ opacity: g.held > 0 ? 1 : 0.6 }}>
      <Td style={{ color: C.text }}>
        <Typed>{g.description}</Typed>
        <div style={{ color: C.faint }}>
          <Value>{[g.item_code, g.hs_code, g.marks].filter(Boolean).join(' · ')}</Value>
        </div>
      </Td>
      <Td style={nowrap}>
        <Link href={`/customs/files?file=${g.file_id}`} style={{ color: C.blue }}>
          <Value>{g.shipment}</Value>
        </Link>
      </Td>
      <Td>
        <Where g={g} h={h} />
      </Td>
      <Td style={nowrap}>
        <Value>{g.since ?? '—'}</Value>
      </Td>
      <Td style={num}>
        <Value>{`${qty(g.quantity)} ${g.uom}`}</Value>
      </Td>
      <Td style={num}>
        <Value>{`${qty(g.held)} ${g.uom}`}</Value>
        {g.on_the_way > 0 && (
          <div style={{ color: C.faint }}>
            <Word>{`On the way out: ${qty(g.on_the_way)}`}</Word>
          </div>
        )}
      </Td>
      <Td>
        <LastDay day={g.last_day} today={h.today} />
      </Td>
      <Td>
        <Btn small variant="ghost" onClick={() => m.place.open({ of: g, v: placeForm(g, h) })}>
          {h.may && g.released && g.held > 0 ? (g.warehouse_id ? 'MOVE' : 'PLACE') : 'HISTORY'}
        </Btn>
      </Td>
    </tr>
  )
}

const History = ({ g }: { g: Goods }) =>
  g.stays.length > 0 && (
    <Table heads={['SINCE', 'WAREHOUSE', 'PLACE', 'PAPER', 'BY']}>
      {g.stays.map(s => (
        <tr key={s.id}>
          <Td style={nowrap}>
            <Value>{s.since}</Value>
          </Td>
          <Td>
            <Typed>{s.warehouse}</Typed>
          </Td>
          <Td>
            <Value>{s.spot}</Value>
          </Td>
          <Td>
            <Value>{s.paper_no}</Value> <Typed>{s.note}</Typed>
          </Td>
          <Td>
            <Value>{s.by}</Value>
          </Td>
        </tr>
      ))}
    </Table>
  )

function PlaceWindow({ m, h }: { m: Bonded; h: Home }) {
  const row = m.place.row
  if (!row) return null
  const { of: g, v } = row
  const can = h.may && g.released && g.held > 0
  const set = (part: Values) => m.place.change(x => ({ ...x, v: { ...x.v, ...part } }))
  return (
    <FormWindow
      title={can ? 'PLACE OF THE GOODS' : 'WHERE THE GOODS WERE'}
      busy={m.busy}
      close={m.place.close}
      save={can ? () => m.savePlace(v) : undefined}
    >
      {can && <Fields specs={placeFields(g, h)} values={v} set={set} />}
      {can && isTransfer(g, v) && (
        <Hint>The goods go to another customs warehouse. Customs agrees to the transfer with its own paper.</Hint>
      )}
      {g.from && (
        <p>
          <Word>Came from the warehouse:</Word> <Typed>{g.from}</Typed>
        </p>
      )}
      <History g={g} />
    </FormWindow>
  )
}

/** Goods of customs files that wait in a bonded warehouse */
export function GoodsTab({ m, h }: { m: Bonded; h: Home }) {
  const wait = waiting(h).length
  return (
    <Card title="GOODS IN BONDED WAREHOUSES">
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          The goods come from the customs files of bonded warehouses. Duty and taxes wait until the goods are taken over
          by another customs file. The last day is the one customs gave.
        </Hint>
        {wait > 0 && (
          <div role="status" style={{ color: C.amber, fontSize: 13, marginTop: 6 }}>
            {`Goods that have no place yet: ${wait}`}
          </div>
        )}
      </div>
      {h.goods.length ? (
        <Table list="bonded-goods" heads={HEADS}>
          {inOrder(h.goods).map(g => (
            <Row key={g.id} {...{ g, m, h }} />
          ))}
        </Table>
      ) : (
        <Empty>No goods in a bonded warehouse yet.</Empty>
      )}
      <PlaceWindow m={m} h={h} />
    </Card>
  )
}
