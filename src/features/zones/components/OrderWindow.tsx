import { useState } from 'react'
import { PickGoods } from '@/features/customs/goods'
import { todayIso } from '@/shared/lib/format'
import { Badge, Btn, C, Empty, Field, Select, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { grid, Hint, nowrap, num, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { MakingTab } from '../hooks/useMaking'
import type { Zones } from '../hooks/useZones'
import {
  certificateOf,
  compared,
  INSIDE,
  isVoid,
  KINDS,
  orderForm,
  over,
  pickKey,
  pickLabel,
  pickOf,
  picksFor,
  signed,
} from '../lib/making'
import type { Making, Order, Stock } from '../lib/making'
import { certificateForm, labelIn, qty } from '../lib/zones'
import { Day, Quantity } from './OrderForms'
import { DeliverPart } from './DeliverPart'
import { FormWindow, Part } from './parts'

/** What was taken beside what the bill of material says */
function Materials({ o }: { o: Order }) {
  const rows = compared(o)
  return (
    <Part title="MATERIAL">
      {rows.length === 0 ? (
        <Empty>No material yet.</Empty>
      ) : (
        <Table heads={['GOODS', 'TAKEN', 'BY THE BILL OF MATERIAL', 'DIFFERENCE']}>
          {rows.map(r => (
            <tr key={r.item_code}>
              <Td style={{ color: C.text }}>
                <Value>
                  {r.item_code} · {r.uom}
                </Value>
              </Td>
              {[r.taken, r.expected, over(r)].map((n, i) => (
                <Td key={i} style={num}>
                  <Value>{qty(n)}</Value>
                </Td>
              ))}
            </tr>
          ))}
        </Table>
      )}
      {o.recipe_version === null && <Hint>There was no approved bill of material on the first day of this order.</Hint>}
    </Part>
  )
}

function Moves({ t, busy, o }: { t: MakingTab; busy: boolean; o: Order }) {
  if (!o.moves.length) return null
  return (
    <Part title="MOVEMENTS">
      <Table heads={['DAY', 'WHAT HAPPENED', 'GOODS AND LOT', 'QUANTITY', 'BY', '']}>
        {o.moves.map(r => (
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
              <div style={{ color: C.faint, fontSize: 12 }}>
                <Typed>{r.reason || ''}</Typed>
              </div>
            </Td>
            <Td style={{ color: C.text }}>
              <Value>{r.item_code}</Value>
              <div style={{ color: C.faint, fontSize: 12 }}>
                <Value>{r.lot_no || ''}</Value>
              </div>
            </Td>
            <Td style={num}>
              <Value>{qty(signed(r))}</Value>
            </Td>
            <Td>
              <Value>{r.by || '—'}</Value>
            </Td>
            <Td>
              {o.status === 'OPEN' && !isVoid(r) && (
                <ReasonButton label="TAKE BACK" busy={busy} run={why => t.undo(r.id, why)} />
              )}
            </Td>
          </tr>
        ))}
      </Table>
    </Part>
  )
}

const PickStock = ({ value, set, picks }: { value: string; set: (key: string) => void; picks: Stock[] }) => (
  <Select
    value={value}
    onChange={set}
    placeholder={picks.length ? 'Choose the goods' : 'Nothing to choose'}
    options={picks.map(p => ({ value: pickKey(p), label: pickLabel(p) }))}
  />
)

/** One movement of an open order. The list shows only what can be taken. */
function AddMove({ t, busy, o, all }: { t: MakingTab; busy: boolean; o: Order; all: Making }) {
  const blank = { goods: '', qty: '' }
  const [f, setF] = useState({ kind: 'ISSUE', moved_on: todayIso(), ...blank })
  const picks = picksFor(f.kind, o, all)
  const byproduct = f.kind === 'BYPRODUCT'
  const goods = byproduct ? { item_code: f.goods, lot_no: '' } : pickOf(picks, f.goods)
  const add = async () => {
    const { kind, moved_on, qty: n } = f
    const ok = await t.saveMove({ order_id: o.id, kind, moved_on, qty: n, ...goods })
    if (ok) setF(now => ({ ...now, ...blank }))
  }
  return (
    <Part title="NEW MOVEMENT">
      <div style={grid}>
        <Field label="WHAT HAPPENED">
          <Select value={f.kind} onChange={kind => setF({ ...f, kind, ...blank })} options={INSIDE} />
        </Field>
        <Field label="GOODS" required>
          {byproduct ? (
            <PickGoods value={f.goods} set={goods => setF(now => ({ ...now, goods }))} />
          ) : (
            <PickStock value={f.goods} set={goods => setF({ ...f, goods })} picks={picks} />
          )}
        </Field>
        <Field label="QUANTITY" required>
          <Quantity value={f.qty} set={n => setF({ ...f, qty: n })} />
        </Field>
        <Field label="DAY">
          <Day value={f.moved_on} set={moved_on => setF({ ...f, moved_on })} />
        </Field>
      </div>
      <div style={{ marginTop: 10 }}>
        <Btn small disabled={busy || !goods.item_code || !f.qty} onClick={add}>
          ADD MOVEMENT
        </Btn>
      </div>
    </Part>
  )
}

/** The end of an order: how much was made. From then on its material is in the products. */
function Finish({ t, busy, o }: { t: MakingTab; busy: boolean; o: Order }) {
  const [f, setF] = useState({ produced: '', day: todayIso() })
  return (
    <Part title="FINISH THE ORDER">
      <div style={{ display: 'flex', gap: 12, alignItems: 'end', flexWrap: 'wrap' }}>
        <Field label="QUANTITY MADE" required>
          <Quantity value={f.produced} set={produced => setF({ ...f, produced })} />
        </Field>
        <Field label="LAST DAY">
          <Day value={f.day} set={day => setF({ ...f, day })} />
        </Field>
        <Btn
          color={C.orange}
          disabled={busy || !f.produced}
          onClick={() => t.step({ id: o.id, action: 'FINISH', ...f })}
        >
          FINISH ORDER
        </Btn>
      </div>
      <Hint>
        Enter returned material, scrap and losses first. What is still in work counts as part of the products.
      </Hint>
    </Part>
  )
}

type Props = { m: Zones; t: MakingTab; o: Order }

/** The steps that are possible now */
function Steps({ m, t, o }: Props) {
  const back = (action: string) => (note: string) => t.step({ id: o.id, action, note })
  const leave = (next: () => void) => () => {
    t.show(null)
    next()
  }
  if (o.status === 'OPEN')
    return (
      <>
        <ReasonButton label="CANCEL ORDER" busy={m.busy} run={back('CANCEL')} />
        <Btn variant="ghost" onClick={leave(() => t.order.open(orderForm(todayIso(), o)))}>
          EDIT
        </Btn>
      </>
    )
  if (o.status === 'CANCELLED') return null
  return (
    <>
      <ReasonButton label="OPEN AGAIN" busy={m.busy} run={back('BACK')} />
      <Btn variant="ghost" onClick={leave(() => m.certificate.open(certificateForm(certificateOf(o), todayIso())))}>
        NEW CERTIFICATE
      </Btn>
    </>
  )
}

const Facts = ({ o }: { o: Order }) => (
  <div style={{ color: C.sec, fontSize: 13 }}>
    <Badge color={o.status === 'OPEN' ? C.amber : C.sec}>{o.status}</Badge>{' '}
    <Value>
      {qty(o.produced)} / {qty(o.planned)} {o.uom} · {o.started_on} – {o.finished_on || '…'}
      {o.reason ? ` · ${o.reason}` : ''}
    </Value>
    {o.in_parts > 0 && (
      <div>
        <Word>Delivered in parts:</Word> <Value>{qty(o.in_parts)}</Value>
      </div>
    )}
  </div>
)

/** One order: its material, its movements, and how it goes on */
export function OrderWindow({ m, t, all, o }: Props & { all: Making }) {
  const open = o.status === 'OPEN'
  return (
    <FormWindow
      title={`${o.order_no} · ${o.item_code}`}
      busy={m.busy}
      close={() => t.show(null)}
      extra={<Steps m={m} t={t} o={o} />}
    >
      <Facts o={o} />
      <Materials o={o} />
      {open && <AddMove t={t} busy={m.busy} o={o} all={all} />}
      <Moves t={t} busy={m.busy} o={o} />
      {open && !o.part_of && <DeliverPart t={t} busy={m.busy} o={o} />}
      {open && <Finish t={t} busy={m.busy} o={o} />}
    </FormWindow>
  )
}
