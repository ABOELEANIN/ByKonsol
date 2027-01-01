import { PickGoods } from '@/features/customs/goods'
import { todayIso } from '@/shared/lib/format'
import { Badge, Btn, C, Empty, Field, Td } from '@/shared/ui/kit'
import { Card, grid, Hint, nowrap, num, Table, Value } from '@/shared/ui/register'
import type { Home, Ica } from '../hooks/useIca'
import { qty } from '../lib/ica'
import { newOrder, type Order } from '../lib/making'
import { ChoiceField, DayField, FormWindow, Named, Num, NumberField, siteOptions, TextField } from './parts'

const COLOR = { OPEN: C.amber, FINISHED: C.green, CANCELLED: C.faint }
export const OrderBadge = ({ o }: { o: Order }) => <Badge color={COLOR[o.status]}>{o.status}</Badge>

function Orders({ m, orders }: { m: Ica; orders: Order[] }) {
  if (!orders.length) return <Empty>No production orders yet.</Empty>
  return (
    <Table
      list="factory-orders"
      heads={['ORDER', 'BATCH', 'PRODUCT', 'FACTORY', 'STATUS', 'PLANNED', 'MADE', 'DAYS', '']}
    >
      {orders.map(o => (
        <tr key={o.id}>
          <Td style={{ ...nowrap, color: C.text }}>
            <Value>{o.order_no}</Value>
          </Td>
          <Td>
            <Value>{o.batch_no || ''}</Value>
          </Td>
          <Named code={o.item_code} below={o.description} />
          <Td>
            <Value>{o.site_code || ''}</Value>
          </Td>
          <Td>
            <OrderBadge o={o} />
          </Td>
          <Td style={num}>
            <Value>
              {qty(o.planned)} {o.uom}
            </Value>
          </Td>
          <Num n={o.produced} />
          <Td style={nowrap}>
            <Value>
              {o.started_on} – {o.finished_on || '…'}
            </Value>
          </Td>
          <Td>
            <Btn small variant="ghost" onClick={() => m.showOrder(o.id)}>
              SHOW
            </Btn>
          </Td>
        </tr>
      ))}
    </Table>
  )
}

function Scrap({ m, home }: { m: Ica; home: Home }) {
  if (!home.scrap.length) return <Empty>No recoverable scrap yet.</Empty>
  return (
    <Table heads={['MATERIAL', 'SCRAP MADE', 'TAKEN OUT', 'STILL HERE', '']}>
      {home.scrap.map(s => (
        <tr key={s.item_code}>
          <Named code={s.item_code} below={s.uom} />
          <Num n={s.made} />
          <Num n={s.gone} />
          <Num n={s.left} />
          <Td>
            {s.left > 0 && (
              <Btn
                small
                variant="ghost"
                onClick={() =>
                  m.scrap.open({ item_code: s.item_code, qty: String(s.left), moved_on: todayIso(), reference: '' })
                }
              >
                TAKE OUT
              </Btn>
            )}
          </Td>
        </tr>
      ))}
    </Table>
  )
}

/** Production orders of the factory and the recoverable scrap they left */
export function Making({ m, home }: { m: Ica; home: Home }) {
  return (
    <>
      <Card
        title="PRODUCTION ORDERS"
        right={
          <Btn small onClick={() => m.newOrder.open(newOrder(todayIso()))}>
            + NEW ORDER
          </Btn>
        }
      >
        <div style={{ padding: '10px 14px' }}>
          <Hint>
            What is written here is what the factory really used. It is compared with your standard and with the figures
            of the authority, and changes neither.
          </Hint>
        </div>
        <Orders m={m} orders={home.orders} />
      </Card>
      <div style={{ height: 14 }} />
      <Card title="RECOVERABLE SCRAP">
        <Scrap m={m} home={home} />
      </Card>
    </>
  )
}

export function OrderFormWindow({ m, home }: { m: Ica; home: Home }) {
  const { row: f, change, close } = m.newOrder
  if (!f) return null
  const set = (part: Partial<typeof f>) => change(x => ({ ...x, ...part }))
  return (
    <FormWindow title="PRODUCTION ORDER" busy={m.busy} close={close} save={() => m.saveOrder(f)}>
      <div style={grid}>
        <TextField label="ORDER NUMBER" required max={60} value={f.order_no} set={order_no => set({ order_no })} />
        <TextField label="BATCH" max={60} value={f.batch_no} set={batch_no => set({ batch_no })} />
        <Field label="PRODUCT" required>
          <PickGoods value={f.item_code} set={item_code => set({ item_code })} />
        </Field>
        <ChoiceField
          label="FACTORY"
          value={f.site_code}
          set={site_code => set({ site_code })}
          none="Choose the factory"
          options={siteOptions(home.sites)}
        />
        <NumberField label="PLANNED QUANTITY" required value={f.planned} set={planned => set({ planned })} />
        <DayField label="STARTED ON" required value={f.started_on} set={started_on => set({ started_on })} />
        <TextField label="NOTE" max={500} value={f.note} set={note => set({ note })} />
      </div>
    </FormWindow>
  )
}

export function ScrapWindow({ m }: { m: Ica }) {
  const { row: f, change, close } = m.scrap
  if (!f) return null
  const set = (part: Partial<typeof f>) => change(x => ({ ...x, ...part }))
  return (
    <FormWindow title={`SCRAP · ${f.item_code}`} busy={m.busy} close={close} save={() => m.saveScrap(f)}>
      <div style={grid}>
        <NumberField label="QUANTITY" required value={f.qty} set={q => set({ qty: q })} />
        <DayField label="DAY" required value={f.moved_on} set={moved_on => set({ moved_on })} />
        <TextField
          label="PAPER THAT ALLOWS IT TO LEAVE"
          required
          value={f.reference}
          set={reference => set({ reference })}
        />
      </div>
    </FormWindow>
  )
}
