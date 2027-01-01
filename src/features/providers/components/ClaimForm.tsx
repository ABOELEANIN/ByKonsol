'use client'
import { useCallback, useState } from 'react'
import { add } from '@/shared/lib/exact'
import { recordOf } from '@/shared/lib/answers'
import type { Db } from '@/infra/supabase/types'
import { Btn, C, Empty, Field, Select, Td, useToast } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import { Card, grid, Hint, Table, Value, Word } from '@/shared/ui/register'
import { providerInvoice, saveInvoice, toInvoice } from '../data/provider'
import { useChange } from '../hooks/useChange'
import { useRead } from '../hooks/useRead'
import { claimToSave, firstShipment, toClaim, type Billable, type Invoice } from '../lib/invoice'
import { isOver, money, nodeName } from '../lib/provider'
import { Box, Data, Fact, Money, pad } from './parts'
import { ShipmentChoice } from './ShipmentChoice'

type Props = {
  claim?: Invoice
  customer: string
  /** The job from which it was opened: its shipment is chosen already */
  job?: string
  close: () => void
  saved: (now: Invoice) => void
}

/** Another shipment: all that was paid for it is ticked */
function all(jobs: Billable[], shipment: string) {
  const costs = jobs.filter(j => j.shipment === shipment).flatMap(j => j.costs)
  const currency = costs[0]?.currency ?? 'EGP'
  return { shipment, currency, picked: costs.filter(c => c.currency === currency).map(c => c.id) }
}

/** What is ticked at first: the lines of the draft, else all that was paid for the shipment */
function start({ claim, customer, job }: Props, jobs: Billable[]) {
  if (claim) {
    const { id, shipment, currency, due_days, note } = claim
    return {
      ...{ id, customer, shipment, currency, due_days: String(due_days), note: note ?? '' },
      picked: claim.lines.flatMap(l => l.cost ?? []),
    }
  }
  return { ...{ id: '', customer, due_days: '30', note: '' }, ...all(jobs, firstShipment(jobs, job)) }
}

function Editor(p: Props & { jobs: Billable[] }) {
  const { close, saved } = p
  // only shipments for which there is something to claim
  const jobs = p.jobs.filter(j => j.costs.length)
  const { flash, node } = useToast()
  const { busy, change, db } = useChange(null, flash)
  const [{ picked, ...form }, setForm] = useState(() => start(p, jobs))
  const its = jobs.filter(j => j.shipment === form.shipment)
  const set = (k: 'currency' | 'due_days' | 'note') => (v: string) => setForm(f => ({ ...f, [k]: v }))
  const rows = toClaim(its, form.currency)
  const mine = rows.filter(c => picked.includes(c.id))
  const currencies = [...new Set([form.currency, ...its.flatMap(j => j.costs.map(c => c.currency))])].sort()
  const pick = (id: string) =>
    setForm(f => ({ ...f, picked: f.picked.includes(id) ? f.picked.filter(x => x !== id) : [...f.picked, id] }))
  async function save() {
    const { ok, data } = await change(x => saveInvoice(x, { p: claimToSave(form, mine) }), 'Draft saved', false)
    if (!ok) return
    setForm(f => ({ ...f, id: String(data) }))
    const claim = recordOf<Invoice>((await providerInvoice(db, String(data))).data)
    if (claim) saved(claim)
  }
  return (
    <Card title="CLAIM REQUEST">
      <div style={{ ...pad, display: 'grid', gap: 16 }}>
        {jobs.length > 0 && (
          <ShipmentChoice jobs={jobs} value={form.shipment} set={s => setForm(f => ({ ...f, ...all(jobs, s) }))} />
        )}
        <div style={grid}>
          <Field label="CURRENCY" required>
            <Select
              value={form.currency}
              onChange={set('currency')}
              options={currencies.map(c => ({ value: c, label: c }))}
            />
          </Field>
          <Field label="DAYS TO PAY" required>
            <Box value={form.due_days} set={set('due_days')} type="number" />
          </Field>
          <Field label="NOTE FOR THE CUSTOMER">
            <Box value={form.note} set={set('note')} max={2000} />
          </Field>
        </div>
        <Hint>Tick what you claim. The amounts are the ones on your receipts, without any addition.</Hint>
      </div>
      {rows.length ? (
        <Table heads={['', 'CHARGE', 'PAID AT', 'PAID TO', 'PAYMENT RECEIPT', 'DAY', 'AMOUNT', 'BY THE TARIFF']}>
          {rows.map(c => (
            <tr key={c.id}>
              <Td>
                <input
                  type="checkbox"
                  aria-label={c.description}
                  checked={picked.includes(c.id)}
                  onChange={() => pick(c.id)}
                />
              </Td>
              <Data>{c.description}</Data>
              <Td>
                <Word>{nodeName(c.node)}</Word>
              </Td>
              <Data>{c.supplier}</Data>
              <Td>
                {c.paper && c.path ? (
                  <Value>{c.paper}</Value>
                ) : (
                  <span style={{ color: C.orange }}>
                    <Word>Receipt is missing</Word>
                  </span>
                )}
              </Td>
              <Data>{c.on}</Data>
              <Money of={c.amount} currency={c.currency} color={isOver(c.amount, c.expected) ? C.red : undefined} />
              <Data>{c.expected ? money(c.expected, c.currency) : ''}</Data>
            </tr>
          ))}
        </Table>
      ) : jobs.length ? (
        <Empty>Choose the shipment</Empty>
      ) : (
        <Empty>Nothing to claim yet. Write down on the job what you paid for this customer.</Empty>
      )}
      <div style={{ ...grid, ...pad, borderTop: `1px solid ${C.border}` }}>
        <Fact name="Total">
          <strong>
            <Value>{money(Number(add(mine.map(c => c.amount))), form.currency)}</Value>
          </strong>
        </Fact>
      </div>
      <div style={{ ...pad, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <Btn disabled={busy || !mine.length} onClick={() => void save()}>
          {busy ? 'SAVING…' : 'SAVE THE DRAFT'}
        </Btn>
        <Btn variant="ghost" disabled={busy} onClick={close}>
          CANCEL
        </Btn>
      </div>
      {node}
    </Card>
  )
}

/** The form of a claim request: everything that was paid for one shipment of the customer and is not claimed yet, to tick */
export function ClaimForm(p: Props) {
  const { customer, claim } = p
  const id = claim?.id
  const ask = useCallback((db: Db) => toInvoice(db, { p_customer: customer, p_invoice: id }), [customer, id])
  const { data, why, load } = useRead<Billable[]>(ask)
  return data ? <Editor {...p} jobs={data} /> : <Waiting why={why} again={load} />
}
