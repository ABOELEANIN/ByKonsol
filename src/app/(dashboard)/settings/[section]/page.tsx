// One setting on a page of its own: lines under SETTINGS in the side menu. The same cards are together on /settings.
import type { ReactNode } from 'react'
import { notFound, redirect } from 'next/navigation'
import { SettingsOrganization } from '@/features/company/settings'
import { ComplianceSettings } from '@/features/customs/settings'
import { FxScheduleSettings } from '@/features/master-data/settings'
import { OrderEntrySettings } from '@/features/orders/settings'
import { PageHeader } from '@/shared/ui/kit'
import { System, pickedOrganization } from '../parts'

type Section = { title: string; card: (company?: string) => ReactNode; ofOrganization?: boolean }
const SECTIONS: Record<string, Section> = {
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
}

/** Had a page of their own until 24 Dec 2026: now a card on ALL SETTINGS */
const CARD: Record<string, string> = {
  account: 'account',
  appearance: 'appearance',
  'my-map': 'my-map',
  'mail-documents': 'mail',
}

type Props = { params: Promise<{ section: string }>; searchParams: Promise<{ company?: string }> }

export default async function SettingPage(props: Props) {
  const { section } = await props.params
  if (Object.hasOwn(CARD, section)) redirect(`/settings?open=${CARD[section]}`)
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
