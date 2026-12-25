import { useState } from 'react'
import { downloadCsv } from '@/shared/lib/download'
import { Badge, Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, grid, Hint, nowrap, num, Table, Value, Word } from '@/shared/ui/register'
import { useReturns, type Returns } from '../hooks/useReturns'
import { labelIn } from '../lib/claims'
import {
  exportsFor,
  lotKey,
  lotOf,
  isHomeUse,
  needsProof,
  newReturn,
  reasonsFor,
  RETURN_REASONS,
  returnsFile,
  stateOf,
  withLot,
  type ReturnedGoods as Goods,
  type ReturnForm,
  type PaidLot,
  type ReturnsHome,
} from '../lib/returns'
import { FormWindow } from './parts'
import { ProofButton } from './ProofButton'

const qty = (n: number | null, uom: string | null) =>
  `${(n || 0).toLocaleString('en-US', { maximumFractionDigits: 3 })} ${uom || ''}`.trim()

const GoodsCell = ({ r }: { r: Goods }) => (
  <Td style={{ color: C.text }}>
    <Value>
      {r.item_code} · {r.lot_no}
    </Value>
    <div style={{ color: C.faint, fontSize: 12 }}>
      <Word>{labelIn(RETURN_REASONS, r.reason)}</Word>
      {r.case_no && (
        <>
          {' · '}
          <Value>{r.case_no}</Value>
        </>
      )}
    </div>
  </Td>
)
const ExportCell = ({ r }: { r: Goods }) => (
  <Td style={nowrap}>
    <Value>
      {r.export_no || '—'} / {r.export_line}
    </Value>
    <div>
      <Value>{r.departed_on ? `${r.departed_on} · ${r.departure_ref}` : r.released_on}</Value>
    </div>
  </Td>
)

function Row({ r, m }: { r: Goods; m: Returns }) {
  return (
    <tr style={{ opacity: r.undone ? 0.6 : 1 }}>
      <GoodsCell r={r} />
      <Td style={num}>
        <Value>{qty(r.qty, r.uom)}</Value>
      </Td>
      <Td style={nowrap}>
        <Value>{r.import_no || '—'}</Value>
      </Td>
      <ExportCell r={r} />
      <Td>
        <Value>
          {r.checked_on} · {r.check_ref}
        </Value>
      </Td>
      <Td style={nowrap}>
        <Value>{r.last_day || '—'}</Value>
      </Td>
      <Td>
        <Badge color={r.undone ? C.faint : r.proven ? C.green : C.amber}>{stateOf(r)}</Badge>
      </Td>
      <Td>
        {needsProof(r) && <ProofButton busy={m.busy} run={(day, ref) => m.prove(r.id, day, ref)} />}
        {!r.undone && <ReasonButton busy={m.busy} label="TAKE BACK" run={note => m.undo(r.id, note)} />}
      </Td>
    </tr>
  )
}

/** The case under REFUSED GOODS that the return belongs to: a must for home use goods */
function CaseBox({ lot, value, set }: { lot?: PaidLot; value: string; set: (id: string) => void }) {
  const cases = lot?.cases ?? []
  const must = isHomeUse(lot)
  if (!must && !cases.length) return null
  return (
    <Field label="CASE OF THE REFUSAL" required={must}>
      <Select
        value={value}
        onChange={set}
        placeholder="Choose"
        options={cases.map(c => ({ value: c.id, label: c.case_no }))}
      />
      {!cases.length && <Hint>Record under REFUSED GOODS that these goods were refused for good.</Hint>}
    </Field>
  )
}

type Set = (part: Partial<ReturnForm>) => void
function Boxes({ f, h, set, pick }: { f: ReturnForm; h: ReturnsHome; set: Set; pick: (lot: string) => void }) {
  const lot = lotOf(h, f.lot)
  const text = (key: 'checked_on' | 'check_ref' | 'released_on' | 'note', more: object) => (
    <Input value={f[key]} onChange={e => set({ [key]: e.target.value })} {...more} />
  )
  return (
    <div style={grid}>
      <Field label="LOT" required>
        <Select
          value={f.lot}
          onChange={pick}
          placeholder="Choose"
          options={h.lots.map(l => ({
            value: lotKey(l),
            label: `${l.item_code} · ${l.lot_no} · ${qty(l.left, l.uom)}`,
          }))}
        />
        {lot && <Hint>{`The duty comes back until ${lot.last_day}`}</Hint>}
      </Field>
      <Field label="EXPORT LINE" required>
        <Select
          value={f.declaration_line_id}
          onChange={declaration_line_id => set({ declaration_line_id })}
          placeholder="Choose"
          options={exportsFor(h, f.lot).map(e => ({
            value: e.line_id,
            label: `${e.declaration_no || '—'} / ${e.line_no} · ${qty(e.quantity, e.uom)}`,
          }))}
        />
        {lot && !exportsFor(h, f.lot).length && <Hint>No export declaration has these goods yet.</Hint>}
      </Field>
      <Field label="QUANTITY" required>
        <Input
          type="number"
          min={0}
          step="any"
          max={lot?.left}
          value={f.qty}
          onChange={e => set({ qty: e.target.value })}
        />
      </Field>
      <Field label="WHY THE DUTY COMES BACK" required>
        <Select value={f.reason} onChange={reason => set({ reason })} placeholder="Choose" options={reasonsFor(lot)} />
      </Field>
      <CaseBox lot={lot} value={f.rejection_id} set={rejection_id => set({ rejection_id })} />
      <Field label="CHECKED BY CUSTOMS ON" required>
        {text('checked_on', { type: 'date' })}
      </Field>
      <Field label="REPORT OF THE CUSTOMS COMMITTEE" required>
        {text('check_ref', { maxLength: 200 })}
      </Field>
      <Field label="LEFT ON">{text('released_on', { type: 'date' })}</Field>
      <Field label="NOTE">{text('note', { maxLength: 2000 })}</Field>
    </div>
  )
}

function ReturnWindow({ m, h }: { m: Returns; h: ReturnsHome }) {
  const { row: f, change, close } = m.form
  if (!f) return null
  return (
    <FormWindow title="GOODS EXPORTED AGAIN" busy={m.busy} close={close} save={() => m.save(f, h)}>
      <Hint>
        For imported goods that leave the country as they came in. A committee of customs checks before that they are
        the same goods. An empty day means today.
      </Hint>
      <div style={{ height: 12 }} />
      <Boxes f={f} h={h} set={part => change(x => ({ ...x, ...part }))} pick={lot => change(x => withLot(x, h, lot))} />
    </FormWindow>
  )
}

const Hints = ({ on, lots }: { on: boolean; lots: number }) => (
  <div style={{ padding: '10px 14px' }}>
    <Hint>
      Duty that was paid comes back when foreign goods leave again unchanged within the time of the law, counted from
      the payment. The claim itself is made under CLAIMS.
    </Hint>
    <Hint>Goods imported for home use come back only when they were refused for their quality: see REFUSED GOODS.</Hint>
    {!on && <Hint>Switch on Drawback in Settings to record goods of drawback imports.</Hint>}
    {on && !lots && <Hint>No lot in stock has paid duty. Record the payment under PAID DUTY.</Hint>}
  </div>
)

/** Imported goods that left again unchanged: their duty comes back under its own rule and its own last day */
export function ReturnedGoods(p: { on: boolean; flash: (msg: string, ok?: boolean) => void; after: () => void }) {
  const m = useReturns(p.flash, p.after)
  const [all, setAll] = useState(false)
  const h = m.home
  if (!h) return <Waiting why={m.why} again={m.load} />
  const canRecord = p.on || h.lots.some(isHomeUse)
  const live = h.returns.filter(r => all || !r.undone)
  return (
    <Card
      title="GOODS EXPORTED AGAIN"
      right={
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {canRecord && (
            <Btn small disabled={!h.lots.length} onClick={() => m.form.open(newReturn)}>
              + GOODS EXPORTED AGAIN
            </Btn>
          )}
          {h.returns.some(r => r.undone) && (
            <Btn small variant="ghost" onClick={() => setAll(!all)}>
              {all ? 'HIDE TAKEN BACK' : 'SHOW TAKEN BACK'}
            </Btn>
          )}
          {live.length > 0 && (
            <Btn small variant="ghost" onClick={() => downloadCsv('exported-again', returnsFile(h.returns))}>
              DOWNLOAD
            </Btn>
          )}
        </div>
      }
    >
      <NoAnswer why={m.why} again={m.load} />
      <Hints on={p.on} lots={h.lots.length} />
      {live.length === 0 ? (
        <Empty>No goods were exported again yet.</Empty>
      ) : (
        <Table
          list="returned-goods"
          ownFile
          heads={['GOODS', 'QUANTITY', 'IMPORT', 'EXPORT', 'CHECKED BY CUSTOMS', 'LAST DAY', 'DUTY', '']}
        >
          {live.map(r => (
            <Row key={r.id} r={r} m={m} />
          ))}
        </Table>
      )}
      <ReturnWindow m={m} h={h} />
    </Card>
  )
}
