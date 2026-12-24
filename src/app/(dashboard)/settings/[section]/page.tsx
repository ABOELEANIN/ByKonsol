// One setting on a page of its own: the lines under SETTINGS in the side menu. The same cards are together on /settings.
import type { ReactNode } from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AppearanceCard } from '@/features/appearance'
import { FeatureSettings } from '@/features/company/features'
import { SettingsOrganization } from '@/features/company/settings'
import { ComplianceSettings } from '@/features/customs/settings'
import { FxScheduleSettings } from '@/features/master-data/settings'
import { MapSettings } from '@/features/my-map/settings'
import { OrderEntrySettings } from '@/features/orders/settings'
import { getSignedIn } from '@/infra/session/user'
import { PageHeader } from '@/shared/ui/kit'
import { Account, System, pickedOrganization } from '../parts'

const link = { fontFamily: "'Poppins',sans-serif", fontSize: 13, color: '#38BDF8' }

async function AccountSettings() {
  const { user } = await getSignedIn()
  return (
    <>
      <Account user={user} />
      <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
        <Link href="/profile" style={link}>
          MY PROFILE
        </Link>
        <Link href="/security" style={link}>
          TWO-STEP SIGN-IN
        </Link>
      </div>
    </>
  )
}

type Section = { title: string; card: (company?: string) => ReactNode; ofOrganization?: boolean }
const SECTIONS: Record<string, Section> = {
  account: { title: 'ACCOUNT SETTINGS', card: () => <AccountSettings /> },
  appearance: { title: 'APPEARANCE SETTINGS', card: () => <AppearanceCard /> },
  'my-map': { title: 'MY MAP SETTINGS', card: () => <MapSettings /> },
  system: { title: 'SYSTEM SETTINGS', card: () => <System /> },
  'exchange-rates': { title: 'EXCHANGE RATE SETTINGS', card: () => <FxScheduleSettings /> },
  'order-entry': {
    title: 'ORDER ENTRY SETTINGS',
    card: company => <OrderEntrySettings key={company} company={company} />,
    ofOrganization: true,
  },
  compliance: {
    title: 'COMPLIANCE SETTINGS',
    card: company => <ComplianceSettings key={company} company={company} />,
    ofOrganization: true,
  },
  'mail-documents': {
    title: 'MAIL & DOCUMENTS ON / OFF',
    card: company => <FeatureSettings key={company} company={company} />,
    ofOrganization: true,
  },
}

type Props = { params: Promise<{ section: string }>; searchParams: Promise<{ company?: string }> }

export default async function SettingPage(props: Props) {
  const { section } = await props.params
  if (!Object.hasOwn(SECTIONS, section)) notFound()
  const { title, card, ofOrganization } = SECTIONS[section]
  const picked = ofOrganization ? await pickedOrganization((await props.searchParams).company) : null
  return (
    <div className="byk-set2" style={{ padding: '24px 32px', maxWidth: 820 }}>
      <PageHeader kicker="SETTINGS" title={title} />
      {picked && <SettingsOrganization {...picked} />}
      {card(picked?.company)}
    </div>
  )
}
