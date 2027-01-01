'use client'
import { C, PageHeader, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Tabs } from '@/shared/ui/register'
import { useQiz, type QizPage, type Tab } from '../hooks/useQiz'
import type { Home } from '../lib/qiz'
import { Addresses, AddressWindow } from './Addresses'
import { EntryWindow } from './EntryWindow'
import { Exceptions } from './Exceptions'
import { Facilities, FacilityWindow } from './Facilities'
import { InvoicesWindow } from './InvoicesWindow'
import { PeriodSheet } from './PeriodSheet'
import { Periods, PeriodWindow } from './Periods'
import { Products, ProductWindow } from './Products'
import { Rules, RuleWindow } from './Rules'

function Part({ m, home }: { m: QizPage; home: Home }) {
  if (m.tab === 'EXCEPTIONS') return <Exceptions m={m} home={home} />
  if (m.tab === 'PRODUCTS') return <Products m={m} home={home} />
  if (m.tab === 'RULES') return <Rules m={m} home={home} />
  if (m.tab === 'FACTORIES')
    return (
      <>
        <Facilities m={m} home={home} />
        <Addresses m={m} home={home} />
      </>
    )
  return m.at ? <PeriodSheet key={m.at.id} m={m} p={m.at} /> : <Periods m={m} home={home} />
}

const tabs = (home: Home): [Tab, string][] => [
  ['PERIODS', 'PERIODS'],
  ['EXCEPTIONS', `EXCEPTIONS (${home.exceptions.length})`],
  ['FACTORIES', 'FACTORIES AND ADDRESSES'],
  ['PRODUCTS', 'ELIGIBLE PRODUCTS'],
  ['RULES', 'REQUIRED SHARES'],
]

/** QUALIFIED ZONES: factories, their periods, what each rule gives, and one list of what stands in the way */
export function Qiz() {
  const { flash, node } = useToast()
  const m = useQiz(flash)
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="MYCOMPLIANCE"
        title="QUALIFIED ZONES"
        sub="Exports to the United States from factories in qualified industrial zones: products, shares, evidence and invoices."
      />
      {!m.home ? (
        <Waiting why={m.why} again={m.load} />
      ) : (
        <>
          <NoAnswer why={m.why} again={m.load} />
          {!m.home.on && (
            <div style={{ color: C.amber, fontSize: 13, marginBottom: 12 }}>
              This module is switched off for this organization. The Logistics Manager can switch it on in Settings.
            </div>
          )}
          <Tabs tabs={tabs(m.home)} at={m.tab} go={m.setTab} />
          <Part m={m} home={m.home} />
          <PeriodWindow m={m} home={m.home} />
          <FacilityWindow m={m} />
          <AddressWindow m={m} home={m.home} />
          <ProductWindow m={m} />
          <RuleWindow m={m} home={m.home} />
          <EntryWindow m={m} home={m.home} />
          <InvoicesWindow m={m} />
        </>
      )}
      {node}
    </div>
  )
}
