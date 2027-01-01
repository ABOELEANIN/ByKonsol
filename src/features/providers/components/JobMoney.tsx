'use client'
import Link from '@/shared/lib/nav'
import { C, Empty, Td } from '@/shared/ui/kit'
import { Card, grid, Hint, Table, Value, Word } from '@/shared/ui/register'
import { result } from '../lib/invoice'
import { money, PAPERS, stateOf, type Job, type PaperKind } from '../lib/provider'
import { Costs } from './Costs'
import type { JobProps } from './JobPage'
import { link } from './JobsTab'
import { Data, Fact, Money, pad, Said } from './parts'

/** The invoices, or the claim requests, in which this job stands */
function Papers({ job, kind }: { job: Job; kind: PaperKind }) {
  const w = PAPERS[kind]
  const rows = (job.invoices ?? []).filter(i => i.kind === kind)
  const may = (job.status === 'OPEN' || job.status === 'DONE') && (kind === 'INVOICE' || job.costs?.some(c => c.rebill))
  return (
    <Card
      title={w.many}
      right={
        may && (
          <Link href={`${w.path}/new?customer=${job.customer_id}&job=${job.id}`} style={link}>
            {w.add}
          </Link>
        )
      }
    >
      {rows.length ? (
        <Table heads={[w.one, 'DAY', 'STATE', 'THIS JOB', 'TOTAL']}>
          {rows.map(i => (
            <tr key={i.id}>
              <Td>
                <Link href={`${w.path}/${i.id}`} style={link}>
                  {i.no ? <Value>{i.no}</Value> : <Word>Draft</Word>}
                </Link>
              </Td>
              <Data>{i.issued}</Data>
              <Td>
                <Said of={stateOf(i)} />
              </Td>
              <Money of={i.here} currency={i.currency} />
              <Money of={i.total} currency={i.currency} />
            </tr>
          ))}
        </Table>
      ) : (
        <Empty>{w.none}</Empty>
      )}
      {kind === 'CLAIM' && (
        <div style={pad}>
          <Hint>Money that you paid for the customer is claimed here with its receipts, not on an invoice.</Hint>
        </div>
      )}
    </Card>
  )
}

/** The money of a job: agreed prices, own costs, invoices and what is left */
export function JobMoney(m: JobProps) {
  const { job } = m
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
      <Papers job={job} kind="CLAIM" />
      <Papers job={job} kind="INVOICE" />
      <Card title="RESULT OF THIS JOB">
        {result(job).map(r => (
          <div key={r.currency} style={{ ...grid, ...pad, borderTop: `1px solid ${C.border}` }}>
            <Fact name="Invoiced and claimed, without tax">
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
