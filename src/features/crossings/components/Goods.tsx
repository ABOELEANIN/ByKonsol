import { qty } from '@/features/industrial/parts'
import { Badge, C, Td } from '@/shared/ui/kit'
import { nowrap, num, Table, Typed, Value, Word } from '@/shared/ui/register'
import { WAIT_STATES, WAITS, type Crossing } from '../lib/crossings'

const amount = (n: number, uom: string | null) => `${qty(n)} ${uom ?? ''}`.trim()
type Named = { description: string | null; item_code: string | null; marks?: string | null }
const Name = ({ g }: { g: Named }) => (
  <Td style={{ color: C.text }}>
    <Typed>{g.description}</Typed> <Value>{[g.item_code, g.marks].filter(Boolean).join(' · ')}</Value>
  </Td>
)

/** Goods abroad for a time: how much came back, was sold there and is still there */
export const AbroadTable = ({ c, today }: { c: Crossing; today: string }) => (
  <Table heads={['GOODS', 'SENT', 'CAME BACK', 'ON THE WAY BACK', 'SOLD ABROAD', 'STILL ABROAD', 'LAST DAY']}>
    {c.goods.map(g => (
      <tr key={g.id}>
        <Name g={g} />
        {[g.quantity, g.back, g.coming, g.sold, g.open].map((n, i) => (
          <Td key={i} style={num}>
            <Value>{amount(n, g.uom)}</Value>
          </Td>
        ))}
        <Td style={{ ...nowrap, color: g.open > 0 && g.last_day && g.last_day < today ? C.red : C.sec }}>
          <Value>{g.last_day ?? '—'}</Value>
        </Td>
      </tr>
    ))}
  </Table>
)

/** Goods of an earlier declaration that this file takes */
export const EarlierTable = ({ c }: { c: Crossing }) => (
  <Table heads={['GOODS', 'QUANTITY', 'EARLIER DECLARATION', 'FIRST SHIPMENT']}>
    {c.taken.map(g => (
      <tr key={g.id}>
        <Name g={g} />
        <Td style={num}>
          <Value>{amount(g.quantity, g.uom)}</Value>
        </Td>
        <Td>
          <Value>{[g.declaration, g.line].filter(Boolean).join(' / ') || '—'}</Value>
        </Td>
        <Td>
          <Value>{g.from ?? '—'}</Value>
        </Td>
      </tr>
    ))}
  </Table>
)

/** The declarations of the file with their goods, the imports behind them and what waits for them */
export const DeclarationTable = ({ c }: { c: Crossing }) => (
  <Table heads={['DECLARATION', 'GOODS', 'IMPORT DECLARATIONS', 'WHAT WAITS FOR IT']}>
    {c.declarations.map(d => (
      <tr key={d.id}>
        <Td style={{ color: C.text }}>
          <Value>{d.no ?? '—'}</Value>
        </Td>
        <Td>
          {d.lines.map(l => (
            <div key={l.id}>
              <Typed>{l.description}</Typed> <Value>{[l.item_code, amount(l.quantity, l.uom)].join(' · ')}</Value>
            </div>
          ))}
        </Td>
        <Td>
          <Value>{d.imports.join(', ') || '—'}</Value>
        </Td>
        <Td>
          {d.waits.length === 0 && <Value>—</Value>}
          {d.waits.map(w => (
            <div key={w.what} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <Word>{WAITS[w.what]}</Word>
              <Badge color={w.state === 'FINISHED' ? C.green : C.amber}>{WAIT_STATES[w.state]}</Badge>
              <Value>{w.no}</Value>
            </div>
          ))}
        </Td>
      </tr>
    ))}
  </Table>
)
