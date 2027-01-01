'use client'
// The work of the warehouse on one shipment, on its page and on the page WAREHOUSE: when the goods were loaded or unloaded, how much
// of each line, and what is damaged.
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import type { Json } from '@/infra/supabase/database.types'
import { Btn } from '@/shared/ui/kit'
import { reopenWarehouse, saveWarehouse } from '../../data/warehouse'
import {
  differs,
  oldestFirst,
  saidOf,
  storeOf,
  warehouseForm,
  warehouseSave,
  type Next,
  type Warehouse,
  type WarehouseForm,
  type WarehouseLine,
} from '../../lib/next'
import { useChange } from './bookingPapers'
import { box, Expected, Field, grid, Moment, Shown } from './fields'
import { Words, Wrong } from './journeyParts'
import { LotsSeen, LotsToLoad } from './Lots'
import { font } from './look'
import { ReceiptWork } from './ReceiptWork'

const lineRow: React.CSSProperties = {
  ...{ ...grid, gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', alignItems: 'end' },
  ...{ borderBottom: '1px solid var(--byk-border)', padding: '12px 0' },
}
const buttons: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 16 }
const amount = (n: number, uom: string | null) => [n, uom].filter(x => x !== null).join(' ')

type GoodsProps = { l: WarehouseLine; children?: React.ReactNode; below?: React.ReactNode }
function Goods({ l, children, below }: GoodsProps) {
  return (
    <div style={lineRow}>
      <Field shown label="GOODS">
        <Shown value={l.name ?? l.code ?? ''} />
      </Field>
      <Field shown label="ORDER LINE">
        <Shown value={`${l.order} / ${l.line}`} />
      </Field>
      <Field shown label="ON THE SHIPMENT">
        <Shown value={amount(l.qty, l.uom)} />
      </Field>
      {children}
      {below}
      {l.held && <Wrong text={`This shipment is on hold: ${l.held}`} />}
    </div>
  )
}

const doneName = (w: Warehouse) => (w.kind === 'LOAD' ? 'LOADED' : 'UNLOADED')
const paperName = (w: Warehouse) => (w.kind === 'LOAD' ? 'DELIVERY NOTE NUMBER' : 'GOODS RECEIPT NUMBER')

function View({ w }: { w: Warehouse }) {
  const done = w.state === 'DONE'
  const facts: [string, React.ReactNode, boolean][] = [
    ['WAREHOUSE', <Shown key="p" value={w.place ?? ''} />, true],
    ['EXPECTED', <Expected key="e" kind={w.kind} at={w.expected} />, true],
    ['TRUCK NUMBER', <Shown key="v" value={w.vessel ?? ''} />, true],
    ['EQUIPMENT', <Shown key="q" value={w.equipment ?? ''} />, true],
    [doneName(w), <Moment key="a" at={w.at} />, done],
    ['ENTERED BY', <Shown key="b" value={w.by ?? ''} />, done],
    [paperName(w), <Shown key="n" value={w.paper ?? ''} />, done],
    ['NOTE', <Shown words key="o" value={w.note ?? ''} />, done && !!w.note],
    ['OPENED AGAIN BECAUSE', <Shown key="r" value={w.reopened ?? ''} />, !!w.reopened],
  ]
  return (
    <>
      <div className="byk-kpi" style={grid}>
        {facts.map(
          ([label, value, shows]) =>
            shows && (
              <Field shown key={label} label={label}>
                {value}
              </Field>
            ),
        )}
      </div>
      {w.lines.map(l => (
        <Goods key={l.id} l={l} below={done && <LotsSeen kind={w.kind} l={l} />}>
          {done && l.done !== null && (
            <>
              <Field shown label={doneName(w)}>
                <Shown value={amount(l.done, l.uom)} />
              </Field>
              <Field shown label="DAMAGED">
                <Shown value={amount(l.damaged ?? 0, l.uom)} />
              </Field>
            </>
          )}
        </Goods>
      ))}
    </>
  )
}

function Amount({ label, value, set }: { label: string; value: string; set: (v: string) => void }) {
  return (
    <Field label={label}>
      <input
        type="number"
        min={0}
        step="any"
        inputMode="decimal"
        style={box}
        value={value}
        onChange={e => set(e.target.value)}
      />
    </Field>
  )
}

/** Another quantity names the oldest lots again */
const amountOf = (l: WarehouseLine, qty: string) =>
  l.lots?.length ? { qty, lots: oldestFirst(l.lots, Number(qty) || 0) } : { qty }

type FormProps = { w: Warehouse; form: WarehouseForm; set: (f: WarehouseForm) => void }
function Boxes({ w, form, set }: FormProps) {
  const line = (id: string, part: Partial<WarehouseForm['lines'][string]>) =>
    set({ ...form, lines: { ...form.lines, [id]: { ...form.lines[id], ...part } } })
  return (
    <>
      <div style={grid}>
        <Field label={`${doneName(w)} *`}>
          <input
            type="datetime-local"
            style={box}
            value={form.at}
            onChange={e => set({ ...form, at: e.target.value })}
          />
        </Field>
        <Field label={paperName(w)}>
          <input
            maxLength={60}
            style={box}
            value={form.paper}
            onChange={e => set({ ...form, paper: e.target.value })}
          />
        </Field>
      </div>
      {w.lines.map(l => (
        <Goods
          key={l.id}
          l={l}
          below={w.kind === 'LOAD' && <LotsToLoad l={l} form={form.lines[l.id]} set={lots => line(l.id, { lots })} />}
        >
          <Amount label={`${doneName(w)} *`} value={form.lines[l.id].qty} set={qty => line(l.id, amountOf(l, qty))} />
          <Amount label="DAMAGED" value={form.lines[l.id].damaged} set={damaged => line(l.id, { damaged })} />
        </Goods>
      ))}
      <Words
        label={differs(w, form) ? 'NOTE: WHY IT DIFFERS OR WHAT IS DAMAGED *' : 'NOTE'}
        value={form.note}
        set={note => set({ ...form, note })}
      />
    </>
  )
}

type Press = [words: string, press: () => void, off?: boolean]
/** The first button is what the person came for, the others are quieter */
const Buttons = ({ all }: { all: Press[] }) => (
  <div style={buttons}>
    {all.map(([words, press, off], i) => (
      <Btn key={words} variant={i ? 'ghost' : undefined} disabled={off} onClick={press}>
        {words}
      </Btn>
    ))}
  </div>
)

type Change = ReturnType<typeof useChange<Next>>
type PartProps = { id: string; w: Warehouse; c: Change; stop: () => void }
function Enter({ id, w, c, stop }: PartProps) {
  const [form, set] = useState(() => warehouseForm(w, new Date()))
  const save = () => c.run(saveWarehouse(createClient(), { p_shipment: id, p: warehouseSave(form) as Json }))
  const missing = !form.at || (differs(w, form) && !form.note.trim())
  return (
    <>
      <Boxes w={w} form={form} set={set} />
      <Buttons
        all={[
          ['SAVE', save, c.busy || missing],
          ['CANCEL', stop, c.busy],
        ]}
      />
    </>
  )
}

function Reopen({ id, w, c, stop }: PartProps) {
  const [reason, setReason] = useState('')
  const open = () => c.run(reopenWarehouse(createClient(), { p_shipment: id, p_why: reason }))
  return (
    <>
      <View w={w} />
      <Words label="WHY IT IS OPENED AGAIN" value={reason} set={setReason} />
      <Buttons
        all={[
          ['OPEN IT AGAIN', open, c.busy || !reason.trim()],
          ['CANCEL', stop, c.busy],
        ]}
      />
    </>
  )
}

const startOf = (w: Warehouse) => {
  if (w.state === 'DONE') return 'OPEN IT AGAIN'
  return w.kind === 'LOAD' ? 'ENTER THE LOADING' : 'ENTER THE UNLOADING'
}
const FromDeclaration = () => (
  <div style={{ fontSize: 13, color: 'var(--byk-dim)', marginTop: 12 }}>
    These goods come into stock from their declaration, so they are not counted twice.
  </div>
)
const unloadedImport = (w: Warehouse) => w.module === 'FIN' && w.state === 'DONE'
type Props = { id: string; first: Warehouse; onDone?: () => void }
export function WarehouseWork({ id, first, onDone }: Props) {
  const [w, setW] = useState(first)
  const [works, setWorks] = useState(false)
  const done = (now: Next) => {
    setW(storeOf(now))
    setWorks(false)
    onDone?.()
  }
  const c = useChange<Next>(done)
  const Part = w.state === 'DONE' ? Reopen : Enter
  return (
    <div style={{ fontFamily: font, fontSize: 14, color: 'var(--byk-text)' }}>
      <div
        role="status"
        style={{ fontWeight: 700, marginBottom: 14, color: w.state === 'DONE' ? '#22C55E' : undefined }}
      >
        {saidOf(w)}
      </div>
      {works ? <Part {...{ id, w, c }} stop={() => setWorks(false)} /> : <View w={w} />}
      <Wrong text={c.why} />
      {!works && w.receipt?.waits && <ReceiptWork id={id} w={w} done={done} />}
      {unloadedImport(w) && <FromDeclaration />}
      {w.may && !works && <Buttons all={[[startOf(w), () => setWorks(true)]]} />}
    </div>
  )
}
