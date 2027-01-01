'use client'
import { useState } from 'react'
import { itemDisplayName } from '@/shared/lib/itemName'
import { todayIso } from '@/shared/lib/format'
import CurrencySelect from '@/shared/ui/CurrencySelect'
import { Btn, C, Empty, Field, inputStyle, Select, Td } from '@/shared/ui/kit'
import { Card, grid, Hint, RecordWindow, Table, Tick, Value, Word } from '@/shared/ui/register'
import { dropCost, saveCost } from '../data/provider'
import { isOver, money, nodeName, NODES, type Cost, type Job } from '../lib/provider'
import type { JobProps } from './JobPage'
import { Box, Data, Money, pad } from './parts'
import { kept, PickReceipt, ReceiptFile, ReceiptWindow } from './Receipt'

type Charge = NonNullable<Job['tariffs']>[number]
const nameOf = (t: Charge) => itemDisplayName({ description: t.name, names: t.names })
const empty = () => ({
  ...{ item: '', description: '', supplier: '', paper: '', on: todayIso(), amount: '', currency: 'EGP' },
  ...{ rebill: false, node: '' },
})
const paidFor = (t: Charge): ReturnType<typeof empty> => ({
  ...{ ...empty(), item: t.item, description: nameOf(t), supplier: t.party ?? '', node: t.node, rebill: true },
  ...{ amount: String(t.expected ?? ''), currency: t.currency ?? 'EGP' },
})
/** The amount is above the tariff of the charge */
function Above({ charge, amount, currency }: { charge?: Charge; amount: string; currency: string }) {
  if (charge?.currency !== currency || !isOver(Number(amount), charge.expected)) return null
  return (
    <div role="note" style={{ color: C.red, fontSize: 12, marginTop: 8 }}>
      <Word>Above the tariff</Word>: <Value>{money(charge.expected!, currency)}</Value>
    </div>
  )
}

/** A cost of the own organization, or money that was paid for the customer; `charge` is a tariff charge of the shipment */
function CostWindow({ job, busy, change, close, charge }: JobProps & { close: () => void; charge?: Charge }) {
  const [f, setF] = useState(() => (charge ? paidFor(charge) : empty()))
  const [file, setFile] = useState<File | null>(null)
  const set = (k: keyof typeof f) => (v: string | boolean) => setF(x => ({ ...x, [k]: v }))
  const save = async () => {
    const { ok } = await change(async db => {
      try {
        return await saveCost(db, { p_job: job.id, p: { ...f, ...(f.rebill ? await kept(job, file) : {}) } })
      } catch (error) {
        return { data: null, error: error as Error }
      }
    }, 'Cost saved')
    if (ok) close()
  }
  return (
    <RecordWindow
      kicker={job.no}
      title={charge ? 'PAID FOR THE CUSTOMER' : 'COST'}
      busy={busy}
      close={close}
      save={() => void save()}
    >
      <div style={grid}>
        <Field label="WHAT IT WAS FOR" required>
          {charge ? <Value>{f.description}</Value> : <Box value={f.description} set={set('description')} />}
        </Field>
        <Field label="AMOUNT" required>
          <Box value={f.amount} set={set('amount')} type="number" />
        </Field>
        <Field label="CURRENCY" required>
          <CurrencySelect value={f.currency} onChange={set('currency')} style={inputStyle} />
        </Field>
        <Field label="DAY" required>
          <Box value={f.on} set={set('on')} type="date" />
        </Field>
        <Field label="PAID TO">
          <Box value={f.supplier} set={set('supplier')} />
        </Field>
        <Field label={f.rebill ? 'NUMBER OF THE RECEIPT' : 'NUMBER OF THE PAPER'}>
          <Box value={f.paper} set={set('paper')} max={60} />
        </Field>
        {f.rebill && !charge && (
          <Field label="PAID AT" required>
            <Select
              value={f.node}
              onChange={set('node')}
              placeholder="Choose…"
              options={NODES.map(([value, label]) => ({ value, label }))}
            />
          </Field>
        )}
        {f.rebill && <PickReceipt file={file} set={setFile} />}
      </div>
      {!charge && (
        <Tick on={f.rebill} set={set('rebill')}>
          Paid for the customer, to be claimed back with the same amount
        </Tick>
      )}
      <Above charge={charge} amount={f.amount} currency={f.currency} />
    </RecordWindow>
  )
}

/** The tariff charges of the shipment that this service provider pays for the customer, each with what the tariff says */
function Charges({ job, pay }: { job: Job; pay?: (t: Charge) => void }) {
  if (!job.tariffs?.length) return null
  return (
    <Card title="TARIFF CHARGES TO PAY FOR THE CUSTOMER">
      <Table heads={['CHARGE', 'PAID AT', 'TARIFF OF', 'BY THE TARIFF', 'PAID', '']}>
        {job.tariffs.map(t => (
          <tr key={t.item}>
            <Data>{nameOf(t)}</Data>
            <Td>
              <Word>{nodeName(t.node)}</Word>
            </Td>
            <Data>{[t.party, t.no].filter(Boolean).join(' · ')}</Data>
            <Td>{t.expected ? <Value>{money(t.expected, t.currency ?? '')}</Value> : <Word>Not known yet</Word>}</Td>
            <Data color={isOver(t.paid ?? 0, t.expected) ? C.red : undefined}>
              {t.paid ? money(t.paid, t.currency ?? '') : ''}
            </Data>
            <Td>
              {pay && (
                <Btn small variant="ghost" onClick={() => pay(t)}>
                  + PAID
                </Btn>
              )}
            </Td>
          </tr>
        ))}
      </Table>
      <div style={pad}>
        <Hint>You pay these charges for the customer and claim the money back with a claim request.</Hint>
      </div>
    </Card>
  )
}

function ReceiptCell({ c, add }: { c: Cost; add?: () => void }) {
  return (
    <Td>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <Value>{c.paper || '—'}</Value>
        <ReceiptFile path={c.path} file={c.file} />
        {add && (
          <Btn small variant="ghost" onClick={add}>
            {c.path ? 'REPLACE' : '+ RECEIPT'}
          </Btn>
        )}
      </div>
    </Td>
  )
}

function CostRow({ c, m, may, receipt }: { c: Cost; m: JobProps; may: boolean; receipt: () => void }) {
  const open = may && (!c.invoice || c.invoice === 'DRAFT')
  return (
    <tr>
      <Data>{c.description}</Data>
      <Data>{c.supplier}</Data>
      <ReceiptCell c={c} add={c.rebill && open ? receipt : undefined} />
      <Data>{c.on}</Data>
      <Money of={c.amount} currency={c.currency} color={isOver(c.amount, c.expected) ? C.red : undefined} />
      <Td>{c.rebill ? <Word>{nodeName(c.node)}</Word> : '—'}</Td>
      <Data>{c.invoice}</Data>
      <Td>
        {may && !c.invoice && (
          <Btn
            small
            variant="ghost"
            color={C.red}
            disabled={m.busy}
            onClick={() => void m.change(db => dropCost(db, { p_cost: c.id }), 'Cost deleted')}
          >
            DELETE
          </Btn>
        )}
      </Td>
    </tr>
  )
}

/** What a job cost: the tariff charges paid for the customer, and the own costs */
export function Costs(m: JobProps) {
  const { job } = m
  const [adding, setAdding] = useState<{ charge?: Charge } | null>(null)
  const [late, setLate] = useState<Cost | null>(null)
  const may = job.status === 'OPEN' || job.status === 'DONE'
  return (
    <>
      <Charges job={job} pay={may ? charge => setAdding({ charge }) : undefined} />
      <Card title="YOUR COSTS" right={may && <Btn onClick={() => setAdding({})}>+ NEW COST</Btn>}>
        {job.costs?.length ? (
          <Table
            heads={[
              'WHAT IT WAS FOR',
              'PAID TO',
              'PAYMENT RECEIPT',
              'DAY',
              'AMOUNT',
              'FOR THE CUSTOMER',
              'CLAIM REQUEST',
              '',
            ]}
          >
            {job.costs.map(c => (
              <CostRow key={c.id} {...{ c, m, may }} receipt={() => setLate(c)} />
            ))}
          </Table>
        ) : (
          <Empty>No costs yet</Empty>
        )}
        <div style={pad}>
          <Hint>The customer never sees your own costs. Only money that you paid for it comes on a claim request.</Hint>
        </div>
      </Card>
      {adding && <CostWindow {...m} charge={adding.charge} close={() => setAdding(null)} />}
      {late && <ReceiptWindow {...m} cost={late} close={() => setLate(null)} />}
    </>
  )
}
