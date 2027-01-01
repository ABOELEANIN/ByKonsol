import { useState } from 'react'
import { PickGoods } from '@/features/customs/goods'
import { Badge, Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, grid, Hint, nowrap, num, Table, Value, Word } from '@/shared/ui/register'
import type { RegisterTab } from '../hooks/useRegister'
import {
  moveName,
  MOVES,
  outForm,
  outsideState,
  PURPOSES,
  type OutForm,
  type Outside as Out,
  type OutsideMove,
  type Register,
} from '../lib/register'
import { labelIn, qty, type Lot } from '../lib/zones'
import { Day, Quantity } from './OrderForms'
import { FormWindow } from './parts'

const COLOR: Record<string, string> = { OUTSIDE: C.amber, LATE: C.red, CLOSED: C.green, 'TAKEN BACK': C.faint }

function Move({ t, o, m, may, busy }: { t: RegisterTab; o: Out; m: OutsideMove; may: boolean; busy: boolean }) {
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', opacity: m.undone_why ? 0.6 : 1 }}>
      <Word>{moveName(m)}</Word>
      <Value>{[m.qty === null ? m.new_day : qty(m.qty), m.moved_on, m.paper_no].join(' · ')}</Value>
      {m.undone_why ? (
        <Badge color={C.faint}>TAKEN BACK</Badge>
      ) : (
        may && (
          <ReasonButton
            label="TAKE BACK"
            busy={busy}
            run={note => t.outside({ id: o.id, action: 'UNDO', move: m.id, note })}
          />
        )
      )}
    </div>
  )
}

/** What happened to goods that are outside: back, stayed under a declaration, or a later last day */
function Next({ t, o, busy, today }: { t: RegisterTab; o: Out; busy: boolean; today: string }) {
  const [f, setF] = useState({ action: 'BACK', qty: '', day: today, last_day: '', paper_no: '' })
  const set = (part: Partial<typeof f>) => setF({ ...f, ...part })
  return (
    <div style={{ ...grid, alignItems: 'end' }}>
      <Field label="WHAT HAPPENED">
        <Select value={f.action} onChange={action => set({ action })} options={MOVES} />
      </Field>
      {f.action === 'NEW_DAY' ? (
        <Field label="NEW LAST DAY" required>
          <Day value={f.last_day} set={last_day => set({ last_day })} />
        </Field>
      ) : (
        <Field label="QUANTITY" required>
          <Quantity value={f.qty} set={n => set({ qty: n })} />
        </Field>
      )}
      <Field label="DAY">
        <Day value={f.day} set={day => set({ day })} />
      </Field>
      <Field label={f.action === 'STAYED' ? 'CUSTOMS DECLARATION' : 'NUMBER OF THE PAPER'} required>
        <Input value={f.paper_no} maxLength={100} onChange={e => set({ paper_no: e.target.value })} />
      </Field>
      <div>
        <Btn small disabled={busy || !f.paper_no.trim()} onClick={() => void t.outside({ ...f, id: o.id })}>
          SAVE
        </Btn>
      </div>
    </div>
  )
}

function Row({ t, o, r, busy }: { t: RegisterTab; o: Out; r: Register; busy: boolean }) {
  const [open, setOpen] = useState(false)
  const state = outsideState(o, r.today)
  const running = state === 'OUTSIDE' || state === 'LATE'
  return (
    <>
      <tr>
        <Td style={{ color: C.text }}>
          <Value>{[o.item_code, o.lot_no].filter(Boolean).join(' · ')}</Value>
          <div style={{ color: C.faint, fontSize: 12 }}>
            <Value>{o.paper_no}</Value>
          </div>
        </Td>
        <Td>
          <Word>{labelIn(PURPOSES, o.purpose)}</Word>
          <div style={{ color: C.faint, fontSize: 12 }}>
            <Value>{o.holder}</Value>
          </div>
        </Td>
        <Td style={num}>
          <Value>
            {qty(o.qty)} {o.uom}
          </Value>
        </Td>
        <Td style={num}>
          <Value>{qty(o.left)}</Value>
        </Td>
        <Td style={nowrap}>
          <Value>
            {o.out_on} – {o.last_day}
          </Value>
        </Td>
        <Td>
          <Badge color={COLOR[state]}>{state}</Badge>
        </Td>
        <Td>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <Btn small variant="ghost" onClick={() => setOpen(!open)}>
              {open ? 'CLOSE' : 'SHOW'}
            </Btn>
            {r.may && state !== 'TAKEN BACK' && !o.moves.some(m => !m.undone_why) && (
              <ReasonButton label="TAKE BACK" busy={busy} run={note => t.outside({ id: o.id, action: 'UNDO', note })} />
            )}
          </div>
        </Td>
      </tr>
      {open && (
        <tr>
          <td colSpan={7} style={{ padding: '10px 12px', fontSize: 13 }}>
            <div style={{ display: 'grid', gap: 10 }}>
              {o.moves.map(m => (
                <Move key={m.id} t={t} o={o} m={m} may={r.may} busy={busy} />
              ))}
              {r.may && running && <Next key={o.moves.length} t={t} o={o} busy={busy} today={r.today} />}
            </div>
          </td>
        </tr>
      )}
    </>
  )
}

/** Goods that left the zone for a time: they stay in its books until they are back or declared */
export function OutsideGoods({ t, r, busy }: { t: RegisterTab; r: Register; busy: boolean }) {
  return (
    <Card
      title="GOODS OUTSIDE FOR A TIME"
      right={
        r.may && (
          <Btn small onClick={() => t.out.open(outForm(r.today))}>
            + GOODS LEAVE
          </Btn>
        )
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          These goods stay in the book of customs, but they cannot be used or sold in the zone while they are outside.
        </Hint>
      </div>
      {r.outside.length === 0 ? (
        <Empty>No goods are outside.</Empty>
      ) : (
        <Table heads={['GOODS AND LOT', 'WHY AND WHERE', 'LEFT THE ZONE', 'STILL OUTSIDE', 'DAYS', 'STATUS', '']}>
          {r.outside.map(o => (
            <Row key={o.id} t={t} o={o} r={r} busy={busy} />
          ))}
        </Table>
      )}
    </Card>
  )
}

export function OutWindow({ t, busy, lots }: { t: RegisterTab; busy: boolean; lots: Lot[] }) {
  const { row: f, change, close } = t.out
  if (!f) return null
  const set = (part: Partial<OutForm>) => change(x => ({ ...x, ...part }))
  const mine = lots.filter(l => l.item_code === f.item_code)
  return (
    <FormWindow title="GOODS LEAVE THE ZONE FOR A TIME" busy={busy} close={close} save={() => t.letOut(f)}>
      <div style={grid}>
        <Field label="GOODS" required>
          <PickGoods value={f.item_code} set={item_code => set({ item_code, lot_no: '' })} />
        </Field>
        <Field label="LOT">
          <Select
            value={f.lot_no}
            onChange={lot_no => set({ lot_no })}
            placeholder="Goods without an import line"
            options={mine.map(l => ({ value: l.lot_no, label: `${l.lot_no} · ${qty(l.left)} ${l.uom || ''}` }))}
          />
        </Field>
        <Field label="QUANTITY" required>
          <Quantity value={f.qty} set={n => set({ qty: n })} />
        </Field>
        <Field label="WHY" required>
          <Select value={f.purpose} onChange={purpose => set({ purpose })} options={PURPOSES} />
        </Field>
        <Field label="WHO HAS THE GOODS" required>
          <Input value={f.holder} maxLength={200} onChange={e => set({ holder: e.target.value })} />
        </Field>
        <Field label="LEFT ON">
          <Day value={f.day} set={day => set({ day })} />
        </Field>
        <Field label="BACK BY" required>
          <Day value={f.last_day} set={last_day => set({ last_day })} />
        </Field>
        <Field label="NUMBER OF THE PAPER" required>
          <Input value={f.paper_no} maxLength={100} onChange={e => set({ paper_no: e.target.value })} />
        </Field>
        <Field label="NOTE">
          <Input value={f.note} maxLength={2000} onChange={e => set({ note: e.target.value })} />
        </Field>
      </div>
    </FormWindow>
  )
}
