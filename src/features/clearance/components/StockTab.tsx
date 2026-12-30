import { Btn, C, Empty, Td } from '@/shared/ui/kit'
import { Card, Hint, Table, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useFiles'
import { say } from '../lib/files'
import { origin } from '../lib/goods'
import { PLACES, ROUTES } from '../lib/words'
import { Amount, Described, LastDay } from './GoodsPart'
import { Plain } from './parts'

const HEADS = [
  ...[
    'GOODS',
    'FROM',
    'CUSTOMS ROUTE',
    'WHERE',
    'QUANTITY',
    'OPEN QUANTITY',
    'ON THE WAY OUT',
    'LAST DAY',
    'DUTY AND TAXES',
  ],
  '',
]

/** Everything customs still counts on, from every file */
export function StockTab({ m }: { m: Loaded }) {
  return (
    <Card title="UNDER CUSTOMS CONTROL">
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Goods of customs files that still have to be taken over or settled. The last day is the one customs gave; the
          app works out none. Goods in TAD, TMP, DRW and the zones are on the pages of those modules.
        </Hint>
      </div>
      {m.stock === null && <Empty>Loading…</Empty>}
      {m.stock?.length === 0 && <Empty>No goods are open with customs.</Empty>}
      {!!m.stock?.length && (
        <Table list="customs-control" heads={HEADS}>
          {m.stock.map(lot => (
            <tr key={lot.id}>
              <Described lot={lot} />
              <Plain>{origin(lot)}</Plain>
              <Td>
                <Word>{say(ROUTES, lot.account)}</Word>
              </Td>
              <Td>
                <Word>{say(PLACES, lot.place)}</Word>
              </Td>
              <Amount of={lot.quantity} uom={lot.uom} />
              <Amount of={lot.open} uom={lot.uom} />
              <Amount of={lot.on_the_way} uom={lot.uom} />
              <LastDay lot={lot} />
              <Td style={{ color: C.amber }}>
                <Word>Pending verification</Word>
              </Td>
              <Td>
                <Btn small disabled={m.busy} onClick={() => void m.open(lot.file_id, 'GOODS')}>
                  OPEN
                </Btn>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}
