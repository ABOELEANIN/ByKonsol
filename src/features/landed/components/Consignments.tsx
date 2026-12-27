import { MODES, MOT_LABEL } from '@/shared/lib/transport'
import { Badge, Btn, C, Empty, Select, Td } from '@/shared/ui/kit'
import { Card, nowrap, num, Table, Value } from '@/shared/ui/register'
import { Segments } from '@/shared/ui/Segments'
import type { Landed } from '../hooks/useLanded'
import { money, onTheWay, portName, portsOf, type Consignment, type Home } from '../lib/landed'

const HEADS = [
  ...['CONSIGNMENT', 'RECEIVED ON', 'MODE OF TRANSPORT', 'PORT OF DISCHARGE'],
  ...['LINES OF GOODS', 'VALUE OF THE GOODS', 'ENTERED COSTS', ''],
]

/** How the goods came and where they were discharged */
function Filters({ m, list }: { m: Landed; list: Consignment[] }) {
  const { mode, port } = m.way
  return (
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', padding: '10px 14px 0' }}>
      <Segments label="Mode of transport" shown value={mode} set={to => m.setWay({ mode: to, port })} choices={MODES} />
      <Select
        aria-label="Port of discharge"
        value={port}
        onChange={to => m.setWay({ mode, port: to })}
        options={[{ value: '', label: 'All ports of discharge' }, ...portsOf(list)]}
        style={{ width: 280, maxWidth: '100%' }}
      />
    </div>
  )
}

function Row({ c, currency, open }: { c: Consignment; currency: string | null; open: () => void }) {
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Value>{c.consignment}</Value>
      </Td>
      <Td style={nowrap}>
        <Value>{c.received_on}</Value>
      </Td>
      <Td>{c.mots.length ? c.mots.map(x => MOT_LABEL[x]).join(' · ') : '—'}</Td>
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

/** The consignments with received goods, by mode of transport and port of discharge */
export function Consignments({ m, home }: { m: Landed; home: Home }) {
  const list = onTheWay(home.consignments, m.way)
  if (!home.consignments.length)
    return (
      <Card title="CONSIGNMENTS">
        <Empty>No received goods yet. Goods come here from a released import declaration.</Empty>
      </Card>
    )
  return (
    <Card title="CONSIGNMENTS">
      <Filters m={m} list={home.consignments} />
      {list.length === 0 ? (
        <Empty>No consignment fits this filter.</Empty>
      ) : (
        <Table list="consignments" ownFile heads={HEADS}>
          {list.map(c => (
            <Row key={c.consignment} c={c} currency={home.currency} open={() => m.file.choose(c.consignment)} />
          ))}
        </Table>
      )}
    </Card>
  )
}
