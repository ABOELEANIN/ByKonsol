'use client'
import { PageHeader, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Tabs } from '@/shared/ui/register'
import { useZones, type Tab } from '../hooks/useZones'
import { Certificates, StepWindow } from './Certificates'
import { CertificateWindow } from './CertificateWindow'
import { Licences, LicenceWindow } from './Licences'
import { NewPeriodWindow, Periods } from './Periods'
import { PeriodWindow } from './PeriodWindow'
import { Production } from './Production'
import { Rules, RuleWindow } from './Rules'

const TABS: [Tab, string][] = [
  ['PERIODS', 'PERIODS'],
  ['PRODUCTION', 'PRODUCTION'],
  ['CERTIFICATES', 'COMPONENT CERTIFICATES'],
  ['LICENCES', 'LICENCES'],
  ['RULES', 'VALUATION RULES'],
]

/** FREE & ECONOMIC ZONES: goods in customs custody are counted and closed per period; a product sold in the country names its parts */
export function ZonesClient() {
  const { flash, node } = useToast()
  const m = useZones(flash)
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="OPERATIONS"
        title="FREE & ECONOMIC ZONES"
        sub="Goods in customs custody counted and closed per period, and what a product consists of when it is sold in the country."
      />
      {!m.home ? (
        <Waiting why={m.why} again={m.load} />
      ) : (
        <>
          <NoAnswer why={m.why} again={m.load} />
          <Tabs tabs={TABS} at={m.tab} go={m.setTab} />
          {m.tab === 'PERIODS' && <Periods m={m} home={m.home} />}
          {m.tab === 'PRODUCTION' && <Production m={m} />}
          {m.tab === 'CERTIFICATES' && <Certificates m={m} home={m.home} />}
          {m.tab === 'LICENCES' && <Licences m={m} home={m.home} />}
          {m.tab === 'RULES' && <Rules m={m} home={m.home} />}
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
  )
}
