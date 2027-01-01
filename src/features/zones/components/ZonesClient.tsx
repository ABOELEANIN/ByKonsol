'use client'
import dynamic from 'next/dynamic'
import { PageHeader, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Tabs } from '@/shared/ui/register'
import { useZones, type Tab, type Zones } from '../hooks/useZones'
import { PAGE, type Zone } from '../lib/zone'
import type { Home } from '../lib/zones'
import { Certificates, StepWindow } from './Certificates'
import { CertificateWindow } from './CertificateWindow'
import { Licences, LicenceWindow } from './Licences'
import { ZoneOfPage } from './parts'
import { NewPeriodWindow, Periods } from './Periods'
import { PeriodWindow } from './PeriodWindow'
import { Production } from './Production'
import { Rules, RuleWindow } from './Rules'

const Registers = dynamic(() => import('./Registers').then(m => m.Registers), { loading: () => null })

const TABS: [Tab, string][] = [
  ['PERIODS', 'PERIODS'],
  ['ENTRIES', 'ENTRY PERMITS'],
  ['PRODUCTION', 'PRODUCTION'],
  ['OUTSIDE', 'GOODS OUTSIDE'],
  ['CERTIFICATES', 'COMPONENT CERTIFICATES'],
  ['LICENCES', 'LICENCES'],
  ['APPROVALS', 'APPROVALS'],
  ['RULES', 'VALUATION RULES'],
  ['FEES', 'FEES'],
]
const PAPERS: Tab[] = ['ENTRIES', 'OUTSIDE', 'APPROVALS', 'FEES']

const Shown = ({ m, home }: { m: Zones; home: Home }) => (
  <>
    {m.tab === 'PERIODS' && <Periods m={m} home={home} />}
    {m.tab === 'PRODUCTION' && <Production m={m} />}
    {m.tab === 'CERTIFICATES' && <Certificates m={m} home={home} />}
    {m.tab === 'LICENCES' && <Licences m={m} home={home} />}
    {m.tab === 'RULES' && <Rules m={m} home={home} />}
    {PAPERS.includes(m.tab) && <Registers m={m} home={home} />}
  </>
)

/** FREE ZONES and ECONOMIC ZONES: the same work on two sets of records that never mix (docs/adr/0104) */
export function ZonesClient({ zone }: { zone: Zone }) {
  const { flash, node } = useToast()
  const m = useZones(zone, flash)
  return (
    <ZoneOfPage.Provider value={zone}>
      <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
        <PageHeader kicker="OPERATIONS" title={PAGE[zone].title} sub={PAGE[zone].sub} />
        {!m.home ? (
          <Waiting why={m.why} again={m.load} />
        ) : (
          <>
            <NoAnswer why={m.why} again={m.load} />
            <Tabs tabs={TABS} at={m.tab} go={m.setTab} />
            <Shown m={m} home={m.home} />
            <NewPeriodWindow m={m} periods={m.home.periods} />
            <PeriodWindow m={m} />
            <CertificateWindow m={m} home={m.home} />
            <StepWindow m={m} home={m.home} />
            <LicenceWindow m={m} />
            <RuleWindow m={m} home={m.home} />
          </>
        )}
        {node}
      </div>
    </ZoneOfPage.Provider>
  )
}
