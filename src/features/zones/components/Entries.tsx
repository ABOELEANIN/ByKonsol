import { PickGoods } from '@/features/customs/goods'
import { Badge, Btn, C, Empty, Field, Input, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, grid, Hint, nowrap, Table, Typed, Value } from '@/shared/ui/register'
import type { RegisterTab } from '../hooks/useRegister'
import { entryForm, NO_GOODS, standing, STANDING, type Entry, type EntryForm, type Register } from '../lib/register'
import { labelIn, qty } from '../lib/zones'
import { Quantity } from './OrderForms'
import { FormWindow, Part } from './parts'

const COLOR: Record<string, string> = { HOLDS: C.green, LATE: C.red, ENDED: C.faint }
/** Whether a paper still holds, as a badge */
export const Standing = ({ is }: { is: string }) => <Badge color={COLOR[is]}>{labelIn(STANDING, is)}</Badge>

function Row({ t, e, busy, r }: { t: RegisterTab; e: Entry; busy: boolean; r: Register }) {
  const over = e.ended_why !== null
  return (
    <tr style={{ opacity: over ? 0.7 : 1 }}>
      <Td style={{ color: C.text }}>
        <Value>{e.permit_no}</Value>
        <div style={{ color: C.faint, fontSize: 12 }}>
          <Value>{e.authority}</Value>
        </div>
      </Td>
      <Td>
        {e.goods.map(g => (
          <div key={g.item_code} style={nowrap}>
            <Value>
              {g.item_code} · {qty(g.used)} / {qty(g.quantity)} {g.uom}
            </Value>
          </div>
        ))}
      </Td>
      <Td>{e.shipments.length ? <Value>{e.shipments.join(', ')}</Value> : '—'}</Td>
      <Td style={nowrap}>
        <Value>
          {e.issued_on} – {e.last_day}
        </Value>
        <div>
          <Standing is={standing(e.last_day, r.today, over)} />
        </div>
      </Td>
      <Td>
        <Value>{e.paper || '—'}</Value>
        {e.ended_why && (
          <div style={{ fontSize: 12 }}>
            <Typed>{e.ended_why}</Typed>
          </div>
        )}
      </Td>
      <Td>
        {r.may && !over && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <Btn small variant="ghost" onClick={() => t.entry.open(entryForm(e))}>
              EDIT
            </Btn>
            <ReasonButton label="END" busy={busy} run={why => t.endEntry(e.id, why)} />
          </div>
        )}
      </Td>
    </tr>
  )
}

/** What may come in under each permit of the authority, and how much of it came in already */
export function Entries({ t, r, busy }: { t: RegisterTab; r: Register; busy: boolean }) {
  return (
    <Card
      title="ENTRY PERMITS"
      right={
        r.may && (
          <Btn small onClick={() => t.entry.open(entryForm())}>
            + NEW ENTRY PERMIT
          </Btn>
        )
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Write the same number in the customs file of a shipment. Then its declaration takes the goods off this permit,
          and it is not sent when the permit has too little left or its last day is over.
        </Hint>
      </div>
      {r.entries.length === 0 ? (
        <Empty>No entry permits yet.</Empty>
      ) : (
        <Table
          list="zone-entry-permits"
          heads={['PERMIT', 'GOODS: USED OF PERMITTED', 'SHIPMENTS', 'VALID', 'PAPER', '']}
        >
          {r.entries.map(e => (
            <Row key={e.id} t={t} e={e} busy={busy} r={r} />
          ))}
        </Table>
      )}
    </Card>
  )
}

function Goods({ f, set }: { f: EntryForm; set: (part: Partial<EntryForm>) => void }) {
  const line = (i: number, part: Partial<EntryForm['goods'][number]>) =>
    set({ goods: f.goods.map((g, at) => (at === i ? { ...g, ...part } : g)) })
  return (
    <Part title="GOODS OF THE PERMIT">
      {f.goods.map((g, i) => (
        <div key={i} style={{ ...grid, alignItems: 'end', marginBottom: 8 }}>
          <Field label="GOODS" required>
            <PickGoods value={g.item_code} set={item_code => line(i, { item_code })} />
          </Field>
          <Field label="QUANTITY" required>
            <Quantity value={g.quantity} set={quantity => line(i, { quantity })} />
          </Field>
          <div>
            <Btn small variant="ghost" onClick={() => set({ goods: f.goods.filter((_, at) => at !== i) })}>
              REMOVE
            </Btn>
          </div>
        </div>
      ))}
      <Btn small variant="ghost" onClick={() => set({ goods: [...f.goods, NO_GOODS] })}>
        + GOODS
      </Btn>
      <Hint>The quantity is in the base unit of the goods.</Hint>
    </Part>
  )
}

export function EntryWindow({ t, busy }: { t: RegisterTab; busy: boolean }) {
  const { row: f, change, close } = t.entry
  if (!f) return null
  const set = (part: Partial<EntryForm>) => change(x => ({ ...x, ...part }))
  const box = (key: Exclude<keyof EntryForm, 'goods'>, max?: number) => (
    <Input type={max ? 'text' : 'date'} value={f[key]} maxLength={max} onChange={e => set({ [key]: e.target.value })} />
  )
  return (
    <FormWindow
      title={f.id ? 'EDIT ENTRY PERMIT' : 'NEW ENTRY PERMIT'}
      busy={busy}
      close={close}
      save={() => t.saveEntry(f)}
    >
      <div style={grid}>
        <Field label="PERMIT NUMBER" required>
          {box('permit_no', 100)}
        </Field>
        <Field label="ZONE AUTHORITY" required>
          {box('authority', 200)}
        </Field>
        <Field label="ISSUED ON" required>
          {box('issued_on')}
        </Field>
        <Field label="LAST DAY" required>
          {box('last_day')}
        </Field>
        <Field label="PAPER OR FILE NAME">{box('paper', 200)}</Field>
        <Field label="NOTE">{box('note', 2000)}</Field>
      </div>
      <Goods f={f} set={set} />
    </FormWindow>
  )
}
