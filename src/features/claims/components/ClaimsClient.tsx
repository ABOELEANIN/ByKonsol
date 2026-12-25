'use client'
import dynamic from 'next/dynamic'
import { PageHeader, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Tabs } from '@/shared/ui/register'
import { useClaims, type Claims, type Tab } from '../hooks/useClaims'
import type { Home } from '../lib/claims'
import { ClaimsList } from './ClaimsList'
import { ClaimWindow } from './ClaimWindow'
import { Guarantees, GuaranteeWindow, MoveWindow } from './Guarantees'
import { Overview } from './Overview'
import { PaidDuty, PaymentWindow } from './PaidDuty'
import { Programmes, ProgrammeWindow } from './Programmes'
import { Sources, SourceWindow } from './Sources'
import { StepWindow } from './StepWindow'

// Tabs that are opened less often are fetched when somebody opens them. Without `loading` the tab before would stay in view.
const loading = () => null
const Extensions = dynamic(() => import('./Extensions').then(m => m.Extensions), { loading })
const Forecast = dynamic(() => import('./Forecast').then(m => m.Forecast), { loading })
const Machinery = dynamic(() => import('./Machinery').then(m => m.Machinery), { loading })
const Pairs = dynamic(() => import('./Pairs').then(m => m.Pairs), { loading })
const RefusedGoods = dynamic(() => import('./RefusedGoods').then(m => m.RefusedGoods), { loading })
const ReturnedGoods = dynamic(() => import('./ReturnedGoods').then(m => m.ReturnedGoods), { loading })
const Reports = dynamic(() => import('./Reports').then(m => m.Reports), { loading })

const TABS: [Tab, string][] = [
  ['OVERVIEW', 'OVERVIEW'],
  ['GUARANTEES', 'GUARANTEES'],
  ['CLAIMS', 'CLAIMS'],
  ['PAID', 'PAID DUTY'],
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

type Part = { m: Claims; home: Home; flash: (msg: string, ok?: boolean) => void }

/** The tabs that read their own list when they are opened */
function OwnList({ m, home, flash }: Part) {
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
      <GuaranteeWindow m={m} />
      <MoveWindow m={m} />
      <ClaimWindow m={m} home={home} />
      <StepWindow m={m} />
      <PaymentWindow m={m} />
      <ProgrammeWindow m={m} home={home} />
      <SourceWindow m={m} />
    </>
  )
}

/** GUARANTEES & CLAIMS: what customs holds, what customs owes, and by when something has to be done */
export function ClaimsClient() {
  const { flash, node } = useToast()
  const m = useClaims(flash)
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="OPERATIONS"
        title="GUARANTEES & CLAIMS"
        sub="Customs guarantees, duty that was paid, claims for duty back and export support, and the days that count."
      />
      {!m.home ? (
        <Waiting why={m.why} again={m.load} />
      ) : (
        <>
          <NoAnswer why={m.why} again={m.load} />
          <Tabs tabs={TABS} at={m.tab} go={m.setTab} />
          <Content m={m} home={m.home} flash={flash} />
        </>
      )}
      {node}
    </div>
  )
}
