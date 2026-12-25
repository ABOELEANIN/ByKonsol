'use client'
import { C, PageHeader, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Tabs } from '@/shared/ui/register'
import { useIda, type Loaded, type Tab } from '../hooks/useIda'
import { Approvals, TakeForm, TakesWindow } from './Approvals'
import { CapacityForm, CapacityTab } from './CapacityTab'
import { ContentFormWindow, ContentTab, ContentWindow } from './ContentTab'
import { LicenceForms, Licences, LicenceWindow } from './Licences'
import { NeedFormWindow, Needs, NeedWindow } from './Needs'
import { ProductForms, Products } from './Products'

const TABS: [Tab, string][] = [
  ['LICENCES', 'LICENCES AND REGISTERS'],
  ['PRODUCTS', 'PRODUCTS AND LINES'],
  ['CAPACITY', 'CAPACITY'],
  ['NEEDS', 'IMPORTATION REQUIREMENTS'],
  ['APPROVALS', 'APPROVALS IN USE'],
  ['CONTENT', 'LOCAL CONTENT'],
]
const PAGES = {
  LICENCES: Licences,
  PRODUCTS: Products,
  CAPACITY: CapacityTab,
  NEEDS: Needs,
  APPROVALS: Approvals,
  CONTENT: ContentTab,
}

function Windows({ m }: { m: Loaded }) {
  const line = m.home.needs.flatMap(n => n.lines).find(l => `line ${l.id}` === m.shown)
  return (
    <>
      <LicenceForms m={m} />
      {m.shownLicence && <LicenceWindow m={m} l={m.shownLicence} />}
      <ProductForms m={m} />
      <CapacityForm m={m} />
      <NeedFormWindow m={m} />
      {m.shownNeed && <NeedWindow m={m} n={m.shownNeed} />}
      <TakeForm m={m} />
      {line && <TakesWindow m={m} l={line} />}
      <ContentFormWindow m={m} />
      {m.shownContent && <ContentWindow m={m} c={m.shownContent} />}
    </>
  )
}

/** INDUSTRIAL DEVELOPMENT AUTHORITY: licences, registered products, capacity, import requirements and local content */
export function IdaClient() {
  const { flash, node } = useToast()
  const m = useIda(flash)
  const { home } = m
  const Page = PAGES[m.tab]
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="INDUSTRIAL COMPLIANCE"
        title="INDUSTRIAL DEVELOPMENT AUTHORITY (IDA)"
        sub="Licences and registers of the factory, registered products and capacity, what has to be imported, and how much of a product is local."
      />
      {!home ? (
        <Waiting why={m.why} again={m.load} />
      ) : (
        <>
          <NoAnswer why={m.why} again={m.load} />
          {!home.on && (
            <p role="status" style={{ color: C.orange, fontSize: 13 }}>
              The module IDA is switched off for this organization. The Logistics Manager can switch it on in Settings.
            </p>
          )}
          <Tabs tabs={TABS} at={m.tab} go={m.setTab} />
          <Page m={{ ...m, home }} />
          <Windows m={{ ...m, home }} />
        </>
      )}
      {node}
    </div>
  )
}
