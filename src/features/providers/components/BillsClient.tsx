'use client'
import { C, PageHeader } from '@/shared/ui/kit'
import { Card, Hint, Tabs } from '@/shared/ui/register'
import { useState } from 'react'
import { PAPERS, type InvoiceRow, type PaperKind } from '../lib/provider'
import { InvoicesTable } from './InvoicesTable'
import { pad } from './parts'

type Tab = 'wait' | 'open' | 'all'
const HAS: Record<Tab, (i: InvoiceRow) => boolean> = {
  wait: i => i.status === 'SENT' || (i.status === 'DISPUTED' && i.kind !== 'CLAIM'),
  open: i => i.status === 'ACCEPTED',
  all: () => true,
}

const SAID: Record<PaperKind, Record<'title' | 'sub' | 'hint', string>> = {
  INVOICE: {
    title: 'INVOICES OF SERVICE PROVIDERS',
    sub: 'What your freight forwarders, truckers and customs brokers invoiced to you',
    hint: 'Accepted invoices do not go into the landed cost by themselves. Enter them there as a bill.',
  },
  CLAIM: {
    title: 'CLAIM REQUESTS',
    sub: 'Tariff charges that your service providers paid for you and claim back with the receipts',
    hint: 'Accepted lines go into the landed cost by themselves, as soon as the goods of the shipment are there.',
  },
}
type Props = { rows: InvoiceRow[]; organization: string; kind?: PaperKind }

/** What service providers invoiced to the organization, to accept or to dispute, or claim back from it, to decide line by line */
export function BillsClient({ rows: both, organization, kind = 'INVOICE' }: Props) {
  const rows = both.filter(i => i.kind === kind)
  const said = SAID[kind]
  const [tab, setTab] = useState<Tab>('wait')
  const n = (t: Tab) => rows.filter(HAS[t]).length
  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <PageHeader kicker={organization.toUpperCase()} title={said.title} sub={said.sub} />
      <Tabs<Tab>
        tabs={[
          ['wait', 'TO DECIDE'],
          ['open', 'TO PAY'],
          ['all', 'ALL'],
        ]}
        at={tab}
        go={setTab}
      />
      <Card title={PAPERS[kind].many} right={<span style={{ color: C.faint, fontSize: 12 }}>{n(tab)}</span>}>
        <InvoicesTable key={tab} rows={rows.filter(HAS[tab])} side="customer" kind={kind} />
        <div style={pad}>
          <Hint>{said.hint}</Hint>
        </div>
      </Card>
    </div>
  )
}
