import { categoryText, type Category } from '@/shared/lib/transport'
import { Categories } from '@/shared/ui/Categories'
import { Badge, Btn, C, Empty, Select, Td } from '@/shared/ui/kit'
import { Card, nowrap, num, Table, Value } from '@/shared/ui/register'
import type { Landed } from '../hooks/useLanded'
import { money, onTheWay, portName, portsOf, type Consignment, type Home } from '../lib/landed'

const HEADS = [
  ...['CONSIGNMENT', 'RECEIVED ON', 'MASTER CATEGORY', 'PORT OF DISCHARGE'],
  ...['LINES OF GOODS', 'VALUE OF THE GOODS', 'ENTERED COSTS', ''],
]

/** How the goods came and where they were discharged */
function Filters({ m, home }: { m: Landed; home: Home }) {
  const { mode, port } = m.way
  return (
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', padding: '10px 14px 0' }}>
      <Categories list={home.categories} value={mode} set={to => m.setWay({ mode: to, port })} />
      <Select
        aria-label="Port of discharge"
        value={port}
        onChange={to => m.setWay({ mode, port: to })}
        options={[{ value: '', label: 'All ports of discharge' }, ...portsOf(home.consignments)]}
        style={{ width: 280, maxWidth: '100%' }}
      />
    </div>
  )
}

type RowProps = { c: Consignment; currency: string | null; categories: Category[]; open: () => void }
function Row({ c, currency, categories, open }: RowProps) {
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Value>{c.consignment}</Value>
      </Td>
      <Td style={nowrap}>
        <Value>{c.received_on}</Value>
      </Td>
      <Td>{c.categories.length ? c.categories.map(x => <div key={x}>{categoryText(categories, x)}</div>) : '—'}</Td>
      <Td>{c.ports.length ? c.ports.map(p => <div key={p.code}>{portName(p)}</div>) : '—'}</Td>
      <Td style={num}>
        <Value>{c.lots}</Value>
      </Td>
      <Td style={num}>
        {c.no_value ? (
          <Badge color={C.orange}>A part is missing</Badge>
        ) : (
          <Value>
            {money(c.goods)} {currency}
          </Value>
        )}
      </Td>
      <Td style={num}>
        <Value>{c.charges}</Value>
      </Td>
      <Td>
        <Btn small variant="ghost" onClick={open}>
          OPEN
        </Btn>
      </Td>
    </tr>
  )
}

/** The consignments with received goods, by master category of transport and port of discharge */
export function Consignments({ m, home }: { m: Landed; home: Home }) {
  const list = onTheWay(home.consignments, m.way)
  if (!home.consignments.length)
    return (
      <Card title="CONSIGNMENTS">
        <Empty>
          No received goods yet. Goods come here from a released import declaration, or without Customs from the GRN of
          an import.
        </Empty>
      </Card>
    )
  return (
    <Card title="CONSIGNMENTS">
      <Filters m={m} home={home} />
      {list.length === 0 ? (
        <Empty>No consignment fits this filter.</Empty>
      ) : (
        <Table list="consignments" ownFile heads={HEADS}>
          {list.map(c => (
            <Row
              key={c.consignment}
              c={c}
              currency={home.currency}
              categories={home.categories}
              open={() => m.file.choose(c.consignment)}
            />
          ))}
        </Table>
      )}
    </Card>
  )
}
