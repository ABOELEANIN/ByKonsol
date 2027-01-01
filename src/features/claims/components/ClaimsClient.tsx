'use client'
import dynamic from 'next/dynamic'
import { useSearchParams } from 'next/navigation'
import { useEffect } from 'react'
import { PageHeader, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Tabs } from '@/shared/ui/register'
import { useClaims, type Claims, type Tab } from '../hooks/useClaims'
import type { Home } from '../lib/claims'
import { ClaimsList } from './ClaimsList'
import { ClaimWindow } from './ClaimWindow'
import { Overview } from './Overview'
import { PaidDuty, PaymentWindow } from './PaidDuty'
import { StepWindow } from './StepWindow'

// Tabs that are opened less often are fetched when somebody opens them. Without `loading` the tab before would stay in view.
const loading = () => null
const Drawback = dynamic(() => import('./Drawback').then(m => m.Drawback), { loading })
const Extensions = dynamic(() => import('./Extensions').then(m => m.Extensions), { loading })
const Forecast = dynamic(() => import('./Forecast').then(m => m.Forecast), { loading })
const Machinery = dynamic(() => import('./Machinery').then(m => m.Machinery), { loading })
const Pairs = dynamic(() => import('./Pairs').then(m => m.Pairs), { loading })
const RefusedGoods = dynamic(() => import('./RefusedGoods').then(m => m.RefusedGoods), { loading })
const Settlement = dynamic(() => import('./Settlement').then(m => m.Settlement), { loading })
const Sources = dynamic(() => import('./Sources').then(m => m.Sources), { loading })
const ReturnedGoods = dynamic(() => import('./ReturnedGoods').then(m => m.ReturnedGoods), { loading })
const Programmes = dynamic(() => import('./Programmes').then(m => m.ProgrammesTab), { loading })
const Guarantees = dynamic(() => import('./Guarantees').then(m => m.GuaranteesTab), { loading })
const Reports = dynamic(() => import('./Reports').then(m => m.Reports), { loading })

const TABS: [Tab, string][] = [
  ['OVERVIEW', 'OVERVIEW'],
  ['GUARANTEES', 'GUARANTEES'],
  ['CLAIMS', 'CLAIMS'],
  ['TAD', 'TEMPORARY ADMISSION'],
  ['PAID', 'PAID DUTY'],
  ['DRAWBACK', 'DRAWBACK ENTITLEMENTS'],
  ['REFUSED', 'REFUSED GOODS'],
  ['RETURNS', 'EXPORTED AGAIN'],
  ['EXTENSIONS', 'EXTRA MONTHS'],
  ['MACHINERY', 'MACHINERY'],
  ['PROGRAMMES', 'SUPPORT PROGRAMMES'],
  ['FORECAST', 'EXPORT MONEY & EXPECTED SUPPORT'],
  ['PAIRS', 'WHAT GOES TOGETHER'],
  ['REPORTS', 'REPORTS'],
  ['SOURCES', 'LEGAL SOURCES'],
]

/** What export support needs without Customs (docs/adr/0127); the other tabs are about declarations */
const ALONE: Tab[] = ['OVERVIEW', 'CLAIMS', 'PROGRAMMES', 'FORECAST', 'REPORTS', 'SOURCES']
/** A portal admin of no organization has neither module, and sees all */
const tabsOf = ({ on }: Home) => TABS.filter(([code]) => on.CST || !on.EDF || ALONE.includes(code))

type Part = { m: Claims; home: Home; flash: (msg: string, ok?: boolean) => void }

/** The tabs that read their own list when they are opened */
function OwnList({ m, home, flash }: Part) {
  if (m.tab === 'TAD') return <Settlement on={home.on.TAD} flash={flash} after={() => void m.load()} />
  if (m.tab === 'DRAWBACK') return <Drawback on={home.on.DRW} flash={flash} after={() => void m.load()} />
  if (m.tab === 'REFUSED') return <RefusedGoods flash={flash} after={() => void m.load()} />
  if (m.tab === 'RETURNS') return <ReturnedGoods on={home.on.DRW} flash={flash} after={() => void m.load()} />
  if (m.tab === 'EXTENSIONS') return <Extensions flash={flash} after={() => void m.load()} />
  if (m.tab === 'FORECAST') return <Forecast on={home.on.EDF} flash={flash} />
  if (m.tab === 'MACHINERY') return <Machinery flash={flash} />
  return m.tab === 'PAIRS' && <Pairs sources={home.sources} flash={flash} />
}

function Content({ m, home, flash }: Part) {
  return (
    <>
      {m.tab === 'OVERVIEW' && <Overview m={m} home={home} />}
      {m.tab === 'GUARANTEES' && <Guarantees m={m} list={home.guarantees} />}
      {m.tab === 'CLAIMS' && <ClaimsList m={m} home={home} flash={flash} />}
      {m.tab === 'PAID' && <PaidDuty m={m} />}
      {m.tab === 'PROGRAMMES' && <Programmes m={m} home={home} />}
      <OwnList m={m} home={home} flash={flash} />
      {m.tab === 'REPORTS' && <Reports home={home} flash={flash} />}
      {m.tab === 'SOURCES' && <Sources m={m} home={home} flash={flash} />}
      <ClaimWindow m={m} home={home} />
      <StepWindow m={m} />
      <PaymentWindow m={m} />
    </>
  )
}

function Shown({ go, ...p }: Part & { go: (to: Tab) => void }) {
  const tabs = tabsOf(p.home)
  const at = tabs.some(([code]) => code === p.m.tab) ? p.m.tab : 'OVERVIEW'
  return (
    <>
      <Tabs tabs={tabs} at={at} go={go} />
      <Content {...p} m={{ ...p.m, tab: at }} />
    </>
  )
}

/** GUARANTEES & CLAIMS: what customs holds, what customs owes, and by when something has to be done */
export function ClaimsClient({ tab }: { tab?: string }) {
  const { flash, node } = useToast()
  const named = useSearchParams()?.get('tab') ?? tab
  const asked = TABS.find(([code]) => code === named)?.[0] ?? 'OVERVIEW'
  const m = useClaims(flash, asked)
  const { setTab } = m
  // another line of the menu leads to another tab of this page
  useEffect(() => setTab(asked), [setTab, asked])
  /** The address names the tab, so that the menu marks its line */
  const go = (to: Tab) => {
    setTab(to)
    window.history.replaceState(null, '', `/customs/claims?tab=${to}`)
  }
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="MYFINANCES"
        title="GUARANTEES & CLAIMS"
        sub="Customs guarantees, duty that was paid, claims for duty back and export support, and the days that count."
      />
      {!m.home ? (
        <Waiting why={m.why} again={m.load} />
      ) : (
        <>
          <NoAnswer why={m.why} again={m.load} />
          <Shown m={m} home={m.home} flash={flash} go={go} />
        </>
      )}
      {node}
    </div>
  )
}
