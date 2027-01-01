'use client'
import Link from '@/shared/lib/nav'
import { useState } from 'react'
import { todayIso } from '@/shared/lib/format'
import { C, PageHeader } from '@/shared/ui/kit'
import { Card, Tabs, Value, Word } from '@/shared/ui/register'
import { PAPERS, PORTALS, summary, type Home, type Kind, type PaperKind } from '../lib/provider'
import { CustomersTab } from './CustomersTab'
import { FleetTab } from './FleetTab'
import { InvoicesTable } from './InvoicesTable'
import { JobsTab, link } from './JobsTab'

type Tab = 'jobs' | 'fleet' | 'claims' | 'invoices' | 'customers'
const tabsOf = (kind: Kind, money: boolean) => {
  const all: [Tab, string][] = [['jobs', 'JOBS']]
  if (kind === 'TRKR') all.push(['fleet', 'TRUCKS & DRIVERS'])
  if (money) all.push(['claims', 'CLAIM REQUESTS'], ['invoices', 'INVOICES'])
  all.push(['customers', 'CUSTOMERS'])
  return all
}

/** The numbers at the top; one that asks for something stands in orange or red */
function Numbers({ home, kind }: { home: Home; kind: Kind }) {
  const n = summary(home, todayIso())
  const all: [name: string, value: number | string, color?: string][] = [
    ['Waiting for your answer', n.waiting, n.waiting ? C.orange : undefined],
    ['Jobs in work', n.open],
    ['Ready to finish', n.ready],
  ]
  if (kind !== 'BRKR') all.splice(1, 0, ['Booking details to add', n.toBook, n.toBook ? C.orange : undefined])
  if (kind === 'TRKR') all.push(['Trips past their day', n.late, n.late ? C.red : undefined])
  if (home.money) {
    all.push(['Finished, not invoiced yet', n.toInvoice, n.toInvoice ? C.orange : undefined])
    all.push(['Invoices past their day', n.lateInvoices, n.lateInvoices ? C.red : undefined])
    all.push(['Customers still owe', n.owed.join(' · ') || '—'])
  }
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
        gap: 12,
        marginBottom: 18,
      }}
    >
      {all.map(([name, value, color]) => (
        <div
          key={name}
          style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: '12px 14px' }}
        >
          <div style={{ fontSize: 18, fontWeight: 700, color: color ?? C.text }}>
            <Value>{value}</Value>
          </div>
          <div style={{ fontSize: 12, color: C.faint, marginTop: 2 }}>
            <Word>{name}</Word>
          </div>
        </div>
      ))}
    </div>
  )
}

function Papers({ home, kind }: { home: Home; kind: PaperKind }) {
  const w = PAPERS[kind]
  return (
    <Card
      title={w.many}
      right={
        home.jobs.length > 0 && (
          <Link href={`${w.path}/new`} style={link}>
            {w.add}
          </Link>
        )
      }
    >
      <InvoicesTable key={kind} rows={(home.invoices ?? []).filter(i => i.kind === kind)} side="provider" kind={kind} />
    </Card>
  )
}

/** The portal of a freight forwarder, a mainland trucker or a customs broker: jobs, invoices and customers */
export function ProviderPortal({ kind, home, organization }: { kind: Kind; home: Home; organization: string }) {
  const [tab, setTab] = useState<Tab>('jobs')
  const { title, sub } = PORTALS[kind]
  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <PageHeader kicker={organization.toUpperCase()} title={title} sub={sub} />
      <Numbers home={home} kind={kind} />
      <Tabs tabs={tabsOf(kind, home.money)} at={tab} go={setTab} />
      {tab === 'jobs' && <JobsTab jobs={home.jobs} kind={kind} />}
      {tab === 'fleet' && <FleetTab />}
      {tab === 'customers' && <CustomersTab home={home} />}
      {tab === 'claims' && <Papers home={home} kind="CLAIM" />}
      {tab === 'invoices' && <Papers home={home} kind="INVOICE" />}
    </div>
  )
}
