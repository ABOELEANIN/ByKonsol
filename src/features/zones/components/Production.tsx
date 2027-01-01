import { downloadCsv } from '@/shared/lib/download'
import { todayIso } from '@/shared/lib/format'
import { Badge, Btn, C, Empty, Td } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, nowrap, num, Table, Typed, Value, Word } from '@/shared/ui/register'
import { useMaking, type MakingTab } from '../hooks/useMaking'
import type { Zones } from '../hooks/useZones'
import { goodsFile, isVoid, KINDS, orderForm, outsideForm, placesFile, signed } from '../lib/making'
import type { Goods, LotPlace, Making, Order } from '../lib/making'
import { labelIn, qty, ZONES } from '../lib/zones'
import { NewOrderWindow, OutsideWindow } from './OrderForms'
import { OrderWindow } from './OrderWindow'

const COLOR = { OPEN: C.amber, FINISHED: C.green, CANCELLED: C.faint }

const Num = ({ n }: { n: number }) => (
  <Td style={{ ...num, color: n < 0 ? C.red : undefined }}>
    <Value>{qty(n)}</Value>
  </Td>
)
/** The code of goods with a line below it */
const Named = ({ code, below, zone }: { code: string; below: string | null; zone: string }) => (
  <>
    <Td>
      <Word>{labelIn(ZONES, zone)}</Word>
    </Td>
    <Td style={{ color: C.text }}>
      <Value>{code}</Value>
      <div style={{ color: C.faint, fontSize: 12 }}>
        <Value>{below || ''}</Value>
      </div>
    </Td>
  </>
)

function Orders({ t, orders }: { t: MakingTab; orders: Order[] }) {
  return (
    <Card
      title="PRODUCTION ORDERS"
      right={
        <Btn small onClick={() => t.order.open(orderForm(todayIso()))}>
          + NEW ORDER
        </Btn>
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Material that goes into work stays in the book of customs. It leaves with an export, a component certificate
          or a release from custody.
        </Hint>
      </div>
      {orders.length === 0 ? (
        <Empty>No production orders yet.</Empty>
      ) : (
        <Table list="zone-orders" ownFile heads={['ORDER', 'ZONE', 'PRODUCT', 'STATUS', 'PLANNED', 'MADE', 'DAYS', '']}>
          {orders.map(o => (
            <tr key={o.id}>
              <Td style={{ ...nowrap, color: C.text }}>
                <Value>{o.order_no}</Value>
              </Td>
              <Named code={o.item_code} below={o.description} zone={o.regime} />
              <Td>
                <Badge color={COLOR[o.status]}>{o.status}</Badge>
              </Td>
              <Td style={num}>
                <Value>
                  {qty(o.planned)} {o.uom}
                </Value>
              </Td>
              <Td style={num}>
                <Value>{qty(o.produced)}</Value>
              </Td>
              <Td style={nowrap}>
                <Value>
                  {o.started_on} – {o.finished_on || '…'}
                </Value>
              </Td>
              <Td>
                <Btn small variant="ghost" onClick={() => t.show(o.id)}>
                  SHOW
                </Btn>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

/** Each lot of the book of customs, split over the four places it can be in */
function Places({ lots }: { lots: LotPlace[] }) {
  return (
    <Card
      title="WHERE THE GOODS IN CUSTODY ARE"
      right={
        <Btn small variant="ghost" disabled={!lots.length} onClick={() => downloadCsv('zone-places', placesFile(lots))}>
          DOWNLOAD
        </Btn>
      }
    >
      {lots.some(l => l.in_store < 0) && (
        <div style={{ padding: '10px 14px' }}>
          <Hint>A store below 0 means that a movement is missing. Check the orders and the releases of this lot.</Hint>
        </div>
      )}
      {lots.length === 0 ? (
        <Empty>There are no goods in custody in this zone.</Empty>
      ) : (
        <Table
          list="zone-stock"
          ownFile
          heads={['ZONE', 'GOODS AND LOT', 'BOOK', 'IN STORE', 'IN WORK', 'IN PRODUCTS', 'SCRAP AND LOSS']}
        >
          {lots.map(l => (
            <tr key={`${l.regime}|${l.item_code}|${l.lot_no}`}>
              <Named code={l.item_code} below={l.lot_no} zone={l.regime} />
              <Num n={l.book} />
              <Num n={l.in_store} />
              <Num n={l.in_work} />
              <Num n={l.in_products} />
              <Num n={l.waste} />
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

/** Local material, products and by-products: they have no import line, so customs keeps no lot of them */
function OtherGoods({ t, goods }: { t: MakingTab; goods: Goods[] }) {
  return (
    <Card
      title="LOCAL MATERIAL, PRODUCTS AND BY-PRODUCTS"
      right={
        <div style={{ display: 'flex', gap: 8 }}>
          <Btn
            small
            variant="ghost"
            disabled={!goods.length}
            onClick={() => downloadCsv('zone-goods', goodsFile(goods))}
          >
            DOWNLOAD
          </Btn>
          <Btn small onClick={() => t.outside.open(outsideForm(todayIso()))}>
            + IN OR OUT
          </Btn>
        </div>
      }
    >
      {goods.length === 0 ? (
        <Empty>No goods without an import line yet.</Empty>
      ) : (
        <Table
          list="zone-other-goods"
          ownFile
          heads={[
            ...['ZONE', 'GOODS', 'ON HAND', 'RECEIVED', 'MADE', 'BY-PRODUCT', 'IN WORK', 'USED', 'SCRAP AND LOSS'],
            ...['EXPORTED', 'SOLD IN THE COUNTRY', 'LEFT THE ZONE'],
          ]}
        >
          {goods.map(g => (
            <tr key={`${g.regime}|${g.item_code}`}>
              <Named code={g.item_code} below={g.description} zone={g.regime} />
              {[g.on_hand, g.received, g.made, g.byproduct, g.in_work, g.used, g.waste, g.exported, g.sold, g.gone].map(
                (n, i) => (
                  <Num key={i} n={n} />
                ),
              )}
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

/** Every paper of goods that came in from the country or left by another way */
function Papers({ t, busy, rows }: { t: MakingTab; busy: boolean; rows: Making['outside'] }) {
  if (!rows.length) return null
  return (
    <Card title="PAPERS OF LOCAL MATERIAL AND OTHER GOODS">
      <Table heads={['DAY', 'WHAT HAPPENED', 'GOODS', 'QUANTITY', 'PAPER', 'REASON', '']}>
        {rows.map(r => (
          <tr key={r.id} style={{ opacity: isVoid(r) ? 0.6 : 1 }}>
            <Td style={nowrap}>
              <Value>{r.moved_on}</Value>
            </Td>
            <Td>
              <Word>{labelIn(KINDS, r.kind)}</Word>
              {r.reverses_id && (
                <div>
                  <Badge color={C.faint}>TAKEN BACK</Badge>
                </div>
              )}
            </Td>
            <Td>
              <Value>{r.item_code}</Value>
            </Td>
            <Td style={num}>
              <Value>{qty(signed(r))}</Value>
            </Td>
            <Td>
              <Value>{r.reference}</Value>
            </Td>
            <Td>
              <Typed>{r.reason || '—'}</Typed>
            </Td>
            <Td>{!isVoid(r) && <ReasonButton label="TAKE BACK" busy={busy} run={why => t.undo(r.id, why)} />}</Td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}

/** What is made in the zones, and where the goods are until a paper lets them out */
export function Production({ m }: { m: Zones }) {
  const t = useMaking(m)
  if (!t.making) return <Waiting why={t.why} again={t.load} />
  return (
    <>
      <NoAnswer why={t.why} again={t.load} />
      <Orders t={t} orders={t.making.orders} />
      <Places lots={t.making.lots} />
      <OtherGoods t={t} goods={t.making.goods} />
      <Papers t={t} busy={m.busy} rows={t.making.outside} />
      <NewOrderWindow t={t} busy={m.busy} />
      <OutsideWindow t={t} busy={m.busy} />
      {t.shown && <OrderWindow key={t.shown.id} m={m} t={t} all={t.making} o={t.shown} />}
    </>
  )
}
