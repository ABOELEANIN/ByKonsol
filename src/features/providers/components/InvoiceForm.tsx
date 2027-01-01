'use client'
import { useCallback, useState } from 'react'
import CurrencySelect from '@/shared/ui/CurrencySelect'
import { Btn, C, Empty, Field, inputStyle, Select, Td, useToast } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import { Card, grid, Hint, num, Table, Value, Word } from '@/shared/ui/register'
import type { Db } from '@/infra/supabase/types'
import { providerInvoice, saveInvoice, toInvoice } from '../data/provider'
import { useChange } from '../hooks/useChange'
import { useRead } from '../hooks/useRead'
import { emptyForm, firstShipment, formOf, linesOf, netOf, sums, toSave } from '../lib/invoice'
import type { Billable, Form, FormLine, Invoice } from '../lib/invoice'
import { money } from '../lib/provider'
import { recordOf } from '@/shared/lib/answers'
import { Box, Fact, pad } from './parts'
import { ShipmentChoice } from './ShipmentChoice'

type Props = {
  invoice?: Invoice
  customer: string
  /** The job whose prices come along at first */
  job?: string
  close: () => void
  saved: (now: Invoice) => void
}

function LineBoxes({ l, form, jobs, set, drop }: LineProps) {
  const job = jobs.find(j => j.id === l.job)
  const box = (k: keyof FormLine) => (v: string) => set({ ...l, [k]: v })
  const over = !!l.agreed && Number(l.price) > Number(l.agreed)
  return (
    <tr>
      <Td>
        <Value>{job?.no ?? '—'}</Value>
      </Td>
      <Td style={{ minWidth: 220 }}>
        <Box name="Service" value={l.description} set={box('description')} max={300} />
        {l.cost && <Hint>Delete this line: money paid for the customer goes on a claim request</Hint>}
      </Td>
      <Td style={{ minWidth: 90 }}>
        {l.cost ? <Value>{l.qty}</Value> : <Box name="Quantity" value={l.qty} set={box('qty')} type="number" />}
      </Td>
      <Td style={{ minWidth: 120 }}>
        {l.cost ? <Value>{l.price}</Value> : <Box name="Price" value={l.price} set={box('price')} type="number" />}
        {over && (
          <div style={{ color: C.red, fontSize: 12 }}>
            <Word>Above the agreed price</Word>
          </div>
        )}
      </Td>
      <Td>{l.agreed ? <Value>{money(Number(l.agreed), form.currency)}</Value> : '—'}</Td>
      <Td style={{ minWidth: 90 }}>
        <Box name="Tax %" value={l.tax} set={box('tax')} type="number" hint="0" />
      </Td>
      <Td style={num}>
        <Value>{money(Number(netOf(l)), form.currency)}</Value>
      </Td>
      <Td>
        <Btn small variant="ghost" color={C.red} onClick={drop}>
          DELETE
        </Btn>
      </Td>
    </tr>
  )
}
type LineProps = { l: FormLine; form: Form; jobs: Billable[]; set: (l: FormLine) => void; drop: () => void }

/** Chooses a job, whose agreed prices become lines */
function AddJob({ jobs, add }: { jobs: Billable[]; add: (j: Billable) => void }) {
  const [id, setId] = useState('')
  const job = jobs.find(j => j.id === id)
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
      <div style={{ flex: '1 1 260px' }}>
        <Field label="ADD A JOB">
          <Select
            value={id}
            onChange={setId}
            placeholder="Choose…"
            options={jobs.map(j => ({
              value: j.id,
              label: [j.no, j.invoiced && `(${j.invoiced})`].filter(Boolean).join(' · '),
            }))}
          />
        </Field>
      </div>
      <Btn disabled={!job} onClick={() => job && add(job)}>
        + ADD ITS LINES
      </Btn>
      {job?.invoiced && (
        <div role="note" style={{ color: C.orange, fontSize: 12 }}>
          <Word>This job is on an invoice already</Word>: <Value>{job.invoiced}</Value>
        </div>
      )}
    </div>
  )
}

function Totals({ form }: { form: Form }) {
  const s = sums(form.lines)
  return (
    <div style={{ ...grid, ...pad, borderTop: `1px solid ${C.border}` }}>
      <Fact name="Net">
        <Value>{money(Number(s.net), form.currency)}</Value>
      </Fact>
      <Fact name="Tax">
        <Value>{money(Number(s.tax), form.currency)}</Value>
      </Fact>
      <Fact name="Total">
        <strong>
          <Value>{money(Number(s.total), form.currency)}</Value>
        </strong>
      </Fact>
    </div>
  )
}

function Head({ form, set }: { form: Form; set: (k: keyof Form) => (v: string) => void }) {
  return (
    <div style={grid}>
      <Field label="INVOICE NUMBER">
        <Box value={form.no} set={set('no')} max={60} />
      </Field>
      <Field label="CURRENCY" required>
        <CurrencySelect value={form.currency} onChange={set('currency')} style={inputStyle} />
      </Field>
      <Field label="DAYS TO PAY" required>
        <Box value={form.due_days} set={set('due_days')} type="number" />
      </Field>
      <Field label="NUMBER AT THE TAX AUTHORITY">
        <Box value={form.tax_paper} set={set('tax_paper')} max={80} />
      </Field>
      <Field label="NOTE FOR THE CUSTOMER">
        <Box value={form.note} set={set('note')} max={2000} />
      </Field>
    </div>
  )
}

/** Another shipment: the lines of its job come along, unless there is a choice or the job is invoiced already */
function forShipment(form: Form, jobs: Billable[], shipment: string, job?: string): Form {
  const its = jobs.filter(j => j.shipment === shipment)
  const from = its.find(j => j.id === job) ?? (its.length === 1 && !its[0].invoiced ? its[0] : undefined)
  const currency = from?.prices[0]?.currency ?? form.currency
  return { ...form, shipment, currency, lines: from ? linesOf(from, currency, []) : [] }
}

/** The first form: a saved invoice as it is; a new one with the lines of the job from which it was opened */
function start({ invoice, customer, job }: Props, jobs: Billable[]): Form {
  if (invoice) return formOf(invoice)
  return forShipment(emptyForm(customer), jobs, firstShipment(jobs, job), job)
}

function Editor(p: Props & { jobs: Billable[] }) {
  const { jobs, close, saved } = p
  const { flash, node } = useToast()
  const { busy, change, db } = useChange(null, flash)
  const [form, setForm] = useState(() => start(p, jobs))
  const set = (k: keyof Form) => (v: string) => setForm(f => ({ ...f, [k]: v }))
  const lines = (to: (now: FormLine[]) => FormLine[]) => setForm(f => ({ ...f, lines: to(f.lines) }))
  async function save() {
    const { ok, data } = await change(x => saveInvoice(x, { p: toSave(form) }), 'Draft saved', false)
    if (!ok) return
    // a second press on SAVE changes this draft and does not make another one
    setForm(f => ({ ...f, id: String(data) }))
    const now = await providerInvoice(db, String(data))
    const invoice = recordOf<Invoice>(now.data)
    if (invoice) saved(invoice)
  }
  return (
    <Card title="INVOICE">
      <div style={{ ...pad, display: 'grid', gap: 16 }}>
        <ShipmentChoice jobs={jobs} value={form.shipment} set={s => setForm(f => forShipment(f, jobs, s))} />
        <Head form={form} set={set} />
        <Hint>Without a number the invoice gets the next one of yours when it is sent, such as INV-2026-0001.</Hint>
        <AddJob
          key={form.shipment}
          jobs={jobs.filter(j => j.shipment === form.shipment)}
          add={j => lines(now => [...now, ...linesOf(j, form.currency, now)])}
        />
      </div>
      {form.lines.length ? (
        <Table heads={['JOB', 'SERVICE', 'QUANTITY', 'PRICE', 'AGREED PRICE', 'TAX %', 'NET', '']}>
          {form.lines.map(l => (
            <LineBoxes
              key={l.at}
              {...{ l, form, jobs }}
              set={x => lines(now => now.map(y => (y.at === l.at ? x : y)))}
              drop={() => lines(now => now.filter(y => y.at !== l.at))}
            />
          ))}
        </Table>
      ) : (
        <Empty>No lines yet. Add a job of this shipment.</Empty>
      )}
      <Totals form={form} />
      <div style={{ ...pad, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <Btn disabled={busy || !form.shipment} onClick={() => void save()}>
          {busy ? 'SAVING…' : 'SAVE THE DRAFT'}
        </Btn>
        <Btn variant="ghost" disabled={busy} onClick={close}>
          CANCEL
        </Btn>
        <Hint>Enter the tax of every line before the invoice is sent, 0 when there is none.</Hint>
      </div>
      {node}
    </Card>
  )
}

/** The form of a draft. The jobs of the customer are read first: a new invoice starts with one of them. */
export function InvoiceForm(p: Props) {
  const { customer, invoice } = p
  const id = invoice?.id
  const ask = useCallback((db: Db) => toInvoice(db, { p_customer: customer, p_invoice: id }), [customer, id])
  const { data, why, load } = useRead<Billable[]>(ask)
  return data ? <Editor {...p} jobs={data} /> : <Waiting why={why} again={load} />
}
