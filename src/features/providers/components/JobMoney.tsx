'use client'
import Link from 'next/link'
import { useState } from 'react'
import { todayIso } from '@/shared/lib/format'
import CurrencySelect from '@/shared/ui/CurrencySelect'
import { Btn, C, Empty, Field, inputStyle, Td } from '@/shared/ui/kit'
import { Card, grid, Hint, RecordWindow, Table, Tick, Value, Word } from '@/shared/ui/register'
import { dropCost, saveCost } from '../data/provider'
import { result } from '../lib/invoice'
import { INVOICE_STATUS, money } from '../lib/provider'
import type { JobProps } from './JobPage'
import { link } from './JobsTab'
import { Box, Data, Fact, Money, pad, Said } from './parts'

const empty = () => ({
  ...{ description: '', supplier: '', paper: '', on: todayIso(), amount: '', currency: 'EGP', rebill: false },
})

function CostWindow({ job, busy, change, close }: JobProps & { close: () => void }) {
  const [f, setF] = useState(empty)
  const set = (k: keyof typeof f) => (v: string | boolean) => setF(x => ({ ...x, [k]: v }))
  const save = async () => (await change(db => saveCost(db, { p_job: job.id, p: f }), 'Cost saved')).ok && close()
  return (
    <RecordWindow kicker={job.no} title="COST" busy={busy} close={close} save={() => void save()}>
      <div style={grid}>
        <Field label="WHAT IT WAS FOR" required>
          <Box value={f.description} set={set('description')} />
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
        <Field label="NUMBER OF THE PAPER">
          <Box value={f.paper} set={set('paper')} max={60} />
        </Field>
      </div>
      <Tick on={f.rebill} set={set('rebill')}>
        Paid out for the customer, to be invoiced with the same amount
      </Tick>
    </RecordWindow>
  )
}

function Costs({ job, busy, change }: JobProps) {
  const [adding, setAdding] = useState(false)
  const may = job.status === 'OPEN' || job.status === 'DONE'
  return (
    <Card title="YOUR COSTS" right={may && <Btn onClick={() => setAdding(true)}>+ NEW COST</Btn>}>
      {job.costs?.length ? (
        <Table
          heads={[
            'WHAT IT WAS FOR',
            'PAID TO',
            'NUMBER OF THE PAPER',
            'DAY',
            'AMOUNT',
            'FOR THE CUSTOMER',
            'INVOICE',
            '',
          ]}
        >
          {job.costs.map(c => (
            <tr key={c.id}>
              <Data>{c.description}</Data>
              <Data>{c.supplier}</Data>
              <Data>{c.paper}</Data>
              <Data>{c.on}</Data>
              <Money of={c.amount} currency={c.currency} />
              <Td>{c.rebill ? <Word>Yes</Word> : '—'}</Td>
              <Data>{c.invoice}</Data>
              <Td>
                {may && !c.invoice && (
                  <Btn
                    small
                    variant="ghost"
                    color={C.red}
                    disabled={busy}
                    onClick={() => void change(db => dropCost(db, { p_cost: c.id }), 'Cost deleted')}
                  >
                    DELETE
                  </Btn>
                )}
              </Td>
            </tr>
          ))}
        </Table>
      ) : (
        <Empty>No costs yet</Empty>
      )}
      <div style={pad}>
        <Hint>The customer never sees your costs. Only money paid out for it comes on the invoice.</Hint>
      </div>
      {adding && <CostWindow {...{ job, busy, change }} close={() => setAdding(false)} />}
    </Card>
  )
}

/** The money of a job: agreed prices, own costs, invoices and what is left */
export function JobMoney(m: JobProps) {
  const { job } = m
  const may = job.status === 'OPEN' || job.status === 'DONE'
  return (
    <>
      {!!job.prices?.length && (
        <Card title="AGREED PRICES">
          <Table heads={['SERVICE', 'CODE', 'PRICE', 'QUANTITY', 'CONTRACT OR OFFER']}>
            {job.prices.map(p => (
              <tr key={p.key}>
                <Td>
                  <Word>{p.name}</Word>
                </Td>
                <Data>{[p.code, p.basis].filter(Boolean).join(' · ')}</Data>
                <Money of={p.price} currency={p.currency} />
                <Data>{p.quantity}</Data>
                <Data>{p.source}</Data>
              </tr>
            ))}
          </Table>
        </Card>
      )}
      <Costs {...m} />
      <Card
        title="INVOICES"
        right={
          may && (
            <Link href={`/provider/invoices/new?customer=${job.customer_id}&job=${job.id}`} style={link}>
              + NEW INVOICE
            </Link>
          )
        }
      >
        {job.invoices?.length ? (
          <Table heads={['INVOICE', 'DAY', 'STATE', 'THIS JOB', 'TOTAL']}>
            {job.invoices.map(i => (
              <tr key={i.id}>
                <Td>
                  <Link href={`/provider/invoices/${i.id}`} style={link}>
                    {i.no ? <Value>{i.no}</Value> : <Word>Draft</Word>}
                  </Link>
                </Td>
                <Data>{i.issued}</Data>
                <Td>
                  <Said of={INVOICE_STATUS[i.status]} />
                </Td>
                <Money of={i.here} currency={i.currency} />
                <Money of={i.total} currency={i.currency} />
              </tr>
            ))}
          </Table>
        ) : (
          <Empty>No invoices yet</Empty>
        )}
        {result(job).map(r => (
          <div key={r.currency} style={{ ...grid, ...pad, borderTop: `1px solid ${C.border}` }}>
            <Fact name="Invoiced without tax">
              <Value>{money(Number(r.invoiced), r.currency)}</Value>
            </Fact>
            <Fact name="Your costs">
              <Value>{money(Number(r.spent), r.currency)}</Value>
            </Fact>
            <Fact name="Left for you">
              <span style={{ color: Number(r.left) < 0 ? C.red : C.green }}>
                <Value>{money(Number(r.left), r.currency)}</Value>
              </span>
            </Fact>
          </div>
        ))}
      </Card>
    </>
  )
}
