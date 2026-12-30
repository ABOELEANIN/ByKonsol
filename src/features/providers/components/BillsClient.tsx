'use client'
import { C, PageHeader } from '@/shared/ui/kit'
import { Card, Hint, Tabs } from '@/shared/ui/register'
import { useState } from 'react'
import type { InvoiceRow } from '../lib/provider'
import { InvoicesTable } from './InvoicesTable'
import { pad } from './parts'

type Tab = 'wait' | 'open' | 'all'
const HAS: Record<Tab, (i: InvoiceRow) => boolean> = {
  wait: i => i.status === 'SENT' || i.status === 'DISPUTED',
  open: i => i.status === 'ACCEPTED',
  all: () => true,
}

/** INVOICES OF SERVICE PROVIDERS: what they invoiced to the organization, to accept or to dispute */
export function BillsClient({ rows, organization }: { rows: InvoiceRow[]; organization: string }) {
  const [tab, setTab] = useState<Tab>('wait')
  const n = (t: Tab) => rows.filter(HAS[t]).length
  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker={organization.toUpperCase()}
        title="INVOICES OF SERVICE PROVIDERS"
        sub="What your freight forwarders, truckers and customs brokers invoiced to you"
      />
      <Tabs<Tab>
        tabs={[
          ['wait', 'TO DECIDE'],
          ['open', 'TO PAY'],
          ['all', 'ALL'],
        ]}
        at={tab}
        go={setTab}
      />
      <Card title="INVOICES" right={<span style={{ color: C.faint, fontSize: 12 }}>{n(tab)}</span>}>
        <InvoicesTable key={tab} rows={rows.filter(HAS[tab])} side="customer" />
        <div style={pad}>
          <Hint>Accepted invoices do not go into the landed cost by themselves. Enter them there as a bill.</Hint>
        </div>
      </Card>
    </div>
  )
}
