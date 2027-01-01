import { useState } from 'react'
import { downloadCsv } from '@/shared/lib/download'
import CurrencySelect from '@/shared/ui/CurrencySelect'
import { Badge, Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, grid, Hint, nowrap, num, Table, Typed, Value, Word } from '@/shared/ui/register'
import { useRejections, type Rejections } from '../hooks/useRejections'
import { labelIn, money } from '../lib/claims'
import {
  caseForm,
  casesFile,
  newCase,
  newSettlement,
  nextStep,
  SETTLEMENTS,
  type Case,
  type CaseForm,
  type RejectionsHome,
} from '../lib/rejections'
import { lotKey } from '../lib/returns'
import { FormWindow } from './parts'
import { RefundRules } from './RefundRules'

const qty = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 3 })

function Papers({ c }: { c: Case }) {
  const list: [string, string | null, string | null][] = [
    ['QUALITY INSPECTION', c.inspected_on, c.inspection_ref],
    ['NON-CONFORMANCE REPORT', null, c.ncr_ref],
    ['QUARANTINE', null, c.quarantine_ref],
    ['FORMAL REJECTION', c.rejected_on, c.rejection_ref],
    ['FINAL REFUSAL', c.final_on, c.final_ref],
    ['SUPPLIER TOLD', c.supplier_told_on, c.supplier_ref],
    ['PERMISSION TO RETURN', null, c.return_ref],
  ]
  return (
    <Table heads={['PAPER', 'DAY', 'NUMBER']}>
      {list.map(([name, day, ref]) => (
        <tr key={name}>
          <Td>
            <Word>{name}</Word>
          </Td>
          <Td style={nowrap}>
            <Value>{day || '—'}</Value>
          </Td>
          <Td>{ref ? <Value>{ref}</Value> : <span style={{ color: C.amber }}>Missing</span>}</Td>
        </tr>
      ))}
    </Table>
  )
}

/** What the supplier does is no refund of customs: it stands in its own table */
function Money({ c, m }: { c: Case; m: Rejections }) {
  return (
    <>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '12px 0 6px' }}>
        <Hint>Supplier, freight, stock and VAT. These amounts are not the refund of customs.</Hint>
        <Btn small variant="ghost" onClick={() => m.money.open(newSettlement(c))}>
          + AMOUNT
        </Btn>
      </div>
      {c.settlements.length > 0 && (
        <Table heads={['KIND', 'AMOUNT', 'DAY', 'NUMBER', '']}>
          {c.settlements.map(s => (
            <tr key={s.id} style={{ opacity: s.reversed || s.reverses_id ? 0.6 : 1 }}>
              <Td>
                <Word>{labelIn(SETTLEMENTS, s.kind)}</Word>
              </Td>
              <Td style={num}>
                <Value>
                  {money(s.amount)} {s.currency}
                </Value>
              </Td>
              <Td style={nowrap}>
                <Value>{s.happened_on}</Value>
              </Td>
              <Td>
                <Typed>{[s.reference, s.note].filter(Boolean).join(' · ')}</Typed>
              </Td>
              <Td>
                {!s.reversed && !s.reverses_id && (
                  <ReasonButton busy={m.busy} label="TAKE BACK" run={note => m.undoMoney(s.id, note)} />
                )}
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </>
  )
}

function Row({ c, m }: { c: Case; m: Rejections }) {
  const [open, setOpen] = useState(false)
  const next = nextStep(c)
  return (
    <>
      <tr>
        <Td style={{ color: C.text }}>
          <Value>{c.case_no}</Value>
          <div style={{ color: C.faint, fontSize: 12 }}>
            <Typed>{c.reason}</Typed>
          </div>
        </Td>
        <Td>
          <Value>
            {c.item_code} · {c.lot_no}
          </Value>
        </Td>
        <Td style={num}>
          <Value>
            {qty(c.rejected_qty)} {c.uom}
          </Value>
        </Td>
        <Td style={num}>
          <Value>{qty(c.returned)}</Value>
        </Td>
        <Td style={nowrap}>
          <Value>
            {c.import_no || '—'} / {c.import_line}
          </Value>
          <div>
            <Value>{c.imported_on || ''}</Value>
          </div>
        </Td>
        <Td style={num}>
          <Value>
            {c.duty_paid === null ? '—' : money(c.duty_paid)} / {c.vat_paid === null ? '—' : money(c.vat_paid)}
          </Value>
        </Td>
        <Td style={nowrap}>
          <Value>{c.last_day || '—'}</Value>
        </Td>
        <Td>
          <Badge color={next === 'Duty can be claimed' ? C.green : C.amber}>{next}</Badge>
        </Td>
        <Td style={nowrap}>
          <Btn small variant="ghost" onClick={() => m.form.open(caseForm(c))}>
            EDIT
          </Btn>{' '}
          <Btn small variant="ghost" onClick={() => setOpen(!open)}>
            {open ? 'CLOSE' : 'OPEN'}
          </Btn>
        </Td>
      </tr>
      {open && (
        <tr>
          <td colSpan={9} style={{ background: C.bg, padding: '10px 14px 14px' }}>
            <Papers c={c} />
            <Money c={c} m={m} />
          </td>
        </tr>
      )}
    </>
  )
}

type Set = (part: Partial<CaseForm>) => void
function Boxes({ f, h, set }: { f: CaseForm; h: RejectionsHome; set: Set }) {
  const box = (label: string, key: keyof CaseForm, more: { type?: string; required?: boolean; max?: number } = {}) => (
    <Field label={label} required={more.required}>
      <Input
        value={f[key]}
        type={more.type}
        {...(more.type === 'number' ? { min: 0, step: 'any' } : { maxLength: more.max ?? 200 })}
        onChange={e => set({ [key]: e.target.value })}
      />
    </Field>
  )
  const date = { type: 'date' }
  return (
    <div style={grid}>
      {!f.id && (
        <Field label="LOT" required>
          <Select
            value={f.lot}
            onChange={lot => set({ lot })}
            placeholder="Choose"
            options={h.lots.map(l => ({
              value: lotKey(l),
              label: `${l.item_code} · ${l.lot_no} · ${qty(l.left)} ${l.uom}`,
            }))}
          />
        </Field>
      )}
      {box('CASE NUMBER', 'case_no', { max: 60 })}
      {box('REFUSED QUANTITY', 'rejected_qty', { type: 'number', required: true })}
      {box('WHY THE GOODS WERE REFUSED', 'reason', { required: true, max: 2000 })}
      {box('QUALITY INSPECTION ON', 'inspected_on', { ...date, required: true })}
      {box('NUMBER OF THE INSPECTION', 'inspection_ref', { required: true })}
      {box('NON-CONFORMANCE REPORT', 'ncr_ref')}
      {box('QUARANTINE', 'quarantine_ref')}
      {box('FORMAL REJECTION ON', 'rejected_on', date)}
      {box('NUMBER OF THE REJECTION', 'rejection_ref')}
      {box('REFUSED FOR GOOD ON', 'final_on', date)}
      {box('NUMBER OF THE FINAL REFUSAL', 'final_ref')}
      {box('SUPPLIER TOLD ON', 'supplier_told_on', date)}
      {box('NUMBER OF THE MESSAGE', 'supplier_ref')}
      {box('PERMISSION TO RETURN', 'return_ref')}
      {box('NOTE', 'note', { max: 2000 })}
    </div>
  )
}

function CaseWindow({ m, h }: { m: Rejections; h: RejectionsHome }) {
  const { row: f, change, close } = m.form
  if (!f) return null
  return (
    <FormWindow title="REFUSED GOODS" busy={m.busy} close={close} save={() => m.save(f, h)}>
      <Hint>
        The papers can be filled in as they come. Goods can leave again when they were refused for good and the
        permission to return them is there.
      </Hint>
      <div style={{ height: 12 }} />
      <Boxes f={f} h={h} set={part => change(x => ({ ...x, ...part }))} />
    </FormWindow>
  )
}

function MoneyWindow({ m }: { m: Rejections }) {
  const { row: f, change, close } = m.money
  if (!f) return null
  const set = (part: Partial<typeof f>) => change(x => ({ ...x, ...part }))
  return (
    <FormWindow title="AMOUNT FOR REFUSED GOODS" busy={m.busy} close={close} save={() => m.saveMoney(f)}>
      <div style={grid}>
        <Field label="KIND" required>
          <Select value={f.kind} onChange={kind => set({ kind })} placeholder="Choose" options={SETTLEMENTS} />
        </Field>
        <Field label="AMOUNT" required>
          <Input type="number" min={0} step="any" value={f.amount} onChange={e => set({ amount: e.target.value })} />
        </Field>
        <Field label="CURRENCY">
          <CurrencySelect value={f.currency} onChange={currency => set({ currency })} />
        </Field>
        <Field label="DAY">
          <Input type="date" value={f.happened_on} onChange={e => set({ happened_on: e.target.value })} />
        </Field>
        <Field label="NUMBER OF THE PAPER" required>
          <Input maxLength={200} value={f.reference} onChange={e => set({ reference: e.target.value })} />
        </Field>
        <Field label="NOTE">
          <Input maxLength={2000} value={f.note} onChange={e => set({ note: e.target.value })} />
        </Field>
      </div>
    </FormWindow>
  )
}

/** Goods refused for their quality: the papers from the inspection to the permission to return them */
export function RefusedGoods(p: { flash: (msg: string, ok?: boolean) => void; after: () => void }) {
  const m = useRejections(p.flash, p.after)
  const h = m.home
  if (!h) return <Waiting why={m.why} again={m.load} />
  return (
    <Card
      title="REFUSED GOODS"
      right={
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Btn small disabled={!h.lots.length} onClick={() => m.form.open(newCase)}>
            + REFUSED GOODS
          </Btn>
          {h.cases.length > 0 && (
            <Btn small variant="ghost" onClick={() => downloadCsv('refused-goods', casesFile(h.cases))}>
              DOWNLOAD
            </Btn>
          )}
        </div>
      }
    >
      <NoAnswer why={m.why} again={m.load} />
      <RefundRules flash={p.flash} />
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Goods imported for home use never get drawback. Only when they are refused for their quality, leave the
          country again unchanged and in time, and the proof is there, can their duty be claimed back.
        </Hint>
        <Hint>
          A refusal or a credit note of the supplier alone gives no right to a refund of customs. Record the return
          under EXPORTED AGAIN and claim under CLAIMS.
        </Hint>
      </div>
      {h.cases.length === 0 ? (
        <Empty>No goods were refused yet.</Empty>
      ) : (
        <Table
          list="refused-goods"
          ownFile
          heads={[
            ...['CASE', 'GOODS', 'REFUSED', 'EXPORTED AGAIN', 'IMPORT', 'PAID DUTY / VAT', 'LAST DAY', 'NEXT STEP', ''],
          ]}
        >
          {h.cases.map(c => (
            <Row key={c.id} c={c} m={m} />
          ))}
        </Table>
      )}
      <CaseWindow m={m} h={h} />
      <MoneyWindow m={m} />
    </Card>
  )
}
