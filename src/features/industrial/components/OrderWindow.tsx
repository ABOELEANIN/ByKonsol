import { useState } from 'react'
import { PickGoods } from '@/features/customs/goods'
import { todayIso } from '@/shared/lib/format'
import { Btn, C, Empty, Field, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { grid, Hint, nowrap, num, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Home, Ica } from '../hooks/useIca'
import { labelIn, qty, type Opt } from '../lib/ica'
import { editOrder, inWork, isVoid, moveForm, MOVES, NAMES_LOSS, type Order } from '../lib/making'
import { OrderBadge } from './Making'
import { ChoiceField, DayField, FormWindow, Named, Num, NumberField, Part, TextField } from './parts'

type Props = { m: Ica; home: Home; o: Order }

/** Rework stays in work and has its own kinds; every other loss names one of the rest */
const lossOptions = (home: Home, kind: string): Opt[] =>
  home.kinds
    .filter(k => (kind === 'REWORK') === (k.bucket === 'REWORK') && k.bucket !== 'BY_PRODUCT')
    .map(k => ({ value: k.code, label: k.name }))

function AddMove({ m, home, o }: Props) {
  const [f, setF] = useState(() => moveForm(todayIso()))
  const set = (part: Partial<typeof f>) => setF(x => ({ ...x, ...part }))
  const lots = home.lots.filter(l => l.item_code === f.item_code)
  const save = async () => {
    if (await m.saveMove({ ...f, order_id: o.id }))
      set({ item_code: '', lot_no: '', qty: '', loss_code: '', output_code: '', reference: '' })
  }
  return (
    <>
      <div style={grid}>
        <ChoiceField label="WHAT HAPPENED" value={f.kind} options={MOVES} set={kind => set({ kind, loss_code: '' })} />
        <Field label="MATERIAL" required>
          <PickGoods value={f.item_code} set={item_code => set({ item_code, lot_no: '' })} />
        </Field>
        {lots.length > 0 && (
          <ChoiceField
            label="LOT"
            value={f.lot_no}
            set={lot_no => set({ lot_no })}
            none="No lot"
            options={lots.map(l => ({ value: l.lot_no, label: `${l.lot_no} · ${qty(l.qty)}` }))}
          />
        )}
        <NumberField label="QUANTITY" required value={f.qty} set={q => set({ qty: q })} />
        <DayField label="DAY" required value={f.moved_on} set={moved_on => set({ moved_on })} />
        {NAMES_LOSS.includes(f.kind) && (
          <ChoiceField
            label="KIND OF LOSS"
            required
            value={f.loss_code}
            set={loss_code => set({ loss_code })}
            none="Choose the kind of loss"
            options={lossOptions(home, f.kind)}
          />
        )}
        {f.kind === 'BY_PRODUCT' && (
          <Field label="BY-PRODUCT" required>
            <PickGoods value={f.output_code} set={output_code => set({ output_code })} />
          </Field>
        )}
        <TextField label="STAGE" max={100} value={f.stage} set={stage => set({ stage })} />
        <TextField label="REFERENCE" value={f.reference} set={reference => set({ reference })} />
      </div>
      <div style={{ marginTop: 10 }}>
        <Btn small disabled={m.busy} onClick={() => void save()}>
          ADD MOVEMENT
        </Btn>
      </div>
    </>
  )
}

function Moves({ m, home, o }: Props) {
  if (!o.moves.length) return <Empty>No movements yet.</Empty>
  return (
    <Table heads={['DAY', 'WHAT HAPPENED', 'MATERIAL', 'QUANTITY', 'REFERENCE', 'BY', '']}>
      {o.moves.map(x => (
        <tr key={x.id} style={{ opacity: isVoid(x) ? 0.55 : 1 }}>
          <Td style={nowrap}>
            <Value>{x.moved_on}</Value>
          </Td>
          <Td>
            {x.reverses_id && <Word>Taken back:</Word>} <Word>{labelIn(MOVES, x.kind)}</Word>
            {x.loss_code && (
              <div style={{ color: C.faint, fontSize: 12 }}>
                <Word>{home.kinds.find(k => k.code === x.loss_code)?.name ?? x.loss_code}</Word>
              </div>
            )}
          </Td>
          <Named code={x.item_code} below={x.lot_no} />
          <Td style={num}>
            <Value>
              {x.reverses_id ? '−' : ''}
              {qty(x.qty)} {x.uom}
            </Value>
          </Td>
          <Td>
            <Typed>{[x.reference, x.reason].filter(Boolean).join(' · ')}</Typed>
          </Td>
          <Td>
            <Value>{x.by || ''}</Value>
          </Td>
          <Td>
            {o.status === 'OPEN' && !isVoid(x) && (
              <ReasonButton busy={m.busy} label="TAKE BACK" run={reason => m.undoMove(x.id, reason)} />
            )}
          </Td>
        </tr>
      ))}
    </Table>
  )
}

function InWork({ o }: { o: Order }) {
  const rows = inWork(o).filter(r => Math.abs(r.qty) > 1e-9)
  if (!rows.length) return <Empty>Nothing is in work.</Empty>
  return (
    <Table heads={['MATERIAL', 'LOT', 'IN WORK']}>
      {rows.map(r => (
        <tr key={`${r.item_code}|${r.lot_no}`}>
          <Named code={r.item_code} below={r.uom} />
          <Td>
            <Value>{r.lot_no || ''}</Value>
          </Td>
          <Num n={r.qty} />
        </tr>
      ))}
    </Table>
  )
}

function Finish({ m, o }: Omit<Props, 'home'>) {
  const [produced, setProduced] = useState('')
  const [day, setDay] = useState(todayIso())
  return (
    <div style={{ ...grid, alignItems: 'end' }}>
      <NumberField label={`MADE (${o.uom})`} required value={produced} set={setProduced} />
      <DayField label="FINISHED ON" required value={day} set={setDay} />
      <div>
        <Btn
          disabled={m.busy || !produced}
          onClick={() => void m.orderStep({ id: o.id, action: 'FINISH', produced, day })}
        >
          FINISH THE ORDER
        </Btn>
      </div>
    </div>
  )
}

export function OrderWindow({ m, home, o }: Props) {
  const step = (action: string) => (note: string) => m.orderStep({ id: o.id, action, note })
  const change = () => {
    m.showOrder(null)
    m.newOrder.open(editOrder(o))
  }
  return (
    <FormWindow title={`${o.order_no} · ${o.item_code}`} busy={m.busy} close={() => m.showOrder(null)}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', color: C.sec, fontSize: 13 }}>
        <OrderBadge o={o} />
        <span>
          <Word>Planned:</Word> <Value>{`${qty(o.planned)} ${o.uom}`}</Value>
        </span>
        {o.produced !== null && (
          <span>
            <Word>Made:</Word> <Value>{`${qty(o.produced)} ${o.uom}`}</Value>
          </span>
        )}
      </div>
      {o.status === 'OPEN' && (
        <Part title="ADD A MOVEMENT">
          <AddMove m={m} home={home} o={o} />
        </Part>
      )}
      <Part title="IN WORK NOW">
        <Hint>When the order ends, this is taken to be in the product. Write down first what stays in work.</Hint>
        <InWork o={o} />
      </Part>
      <Part title="MOVEMENTS">
        <Moves m={m} home={home} o={o} />
      </Part>
      {o.status === 'OPEN' && (
        <Part title="END OF THE ORDER">
          <Finish m={m} o={o} />
        </Part>
      )}
      <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
        {o.status === 'OPEN' && (
          <>
            <Btn small variant="ghost" onClick={change}>
              CHANGE
            </Btn>
            <ReasonButton busy={m.busy} label="CANCEL THE ORDER" run={step('CANCEL')} />
          </>
        )}
        {o.status === 'FINISHED' && <ReasonButton busy={m.busy} label="OPEN AGAIN" run={step('BACK')} />}
      </div>
    </FormWindow>
  )
}
