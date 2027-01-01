// ALL SETTINGS: every setting of a person and of the organization is a card here that opens and closes.
import { redirect } from '@/infra/http/open'
import { TimeZoneSettings } from '@/features/account/settings'
import { AppearanceCard } from '@/features/appearance'
import { DemoSettings, SuperAdminSettings } from '@/features/admin/settings'
import { FeatureSettings } from '@/features/company/features'
import { DataEntrySettings, SettingsOrganization, UserModuleSettings } from '@/features/company/settings'
import { CompanyProfileSettings } from '@/features/company/profile'
import { ComplianceSettings, LogisticsSettings } from '@/features/customs/settings'
import { FxScheduleSettings } from '@/features/master-data/settings'
import { EmailSettings, WecomSettings, WhatsAppSettings } from '@/features/messaging/settings'
import { MapSettings, StatusSettings } from '@/features/my-map/settings'
import { OrderEntrySettings } from '@/features/orders/settings'
import { getMe, mayUseMyMap } from '@/infra/session/me'
import { getSignedIn } from '@/infra/session/user'
import { PageHeader } from '@/shared/ui/kit'
import { SettingsVisit } from '@/shared/ui/SettingsCard'
import { Account, System, pickedOrganization, portalOrganizations } from './parts'

const GRID_CSS =
  '.byk-set2{padding:24px 32px;max-width:1280px}.byk-set2-cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:24px;align-items:start}@media (max-width:900px){.byk-set2{padding:16px}.byk-set2-cards{grid-template-columns:minmax(0,1fr)}}'

export default async function SettingsPage(props: { searchParams: Promise<{ company?: string }> }) {
  const me = await getMe()
  if (!me) redirect('/login')
  const { user } = await getSignedIn()
  const picked = await pickedOrganization((await props.searchParams).company)
  const company = picked?.company
  const mailAdmin = me.portal_role === 'logistics_manager' || me.portal_role === 'stakeholder_admin'

  return (
    <div className="byk-set2">
      <style>{GRID_CSS}</style>
      <PageHeader kicker="SETTINGS" title="ALL SETTINGS" sub="ACCOUNT & SYSTEM CONFIGURATION" />
      {picked && <SettingsOrganization {...picked} />}
      <SettingsVisit>
        <div className="byk-set2-cards">
          <Account user={user} />
          <TimeZoneSettings />
          <AppearanceCard />
          {mayUseMyMap(me) && <MapSettings superAdmin={me.isSuperAdmin} />}
          {me.isSuperAdmin && <StatusSettings />}
          <EmailSettings
            companyId={me.tenant_id}
            companyName={me.organization_name}
            isCompanyAdmin={mailAdmin}
            myEmail={me.email}
          />
          <WhatsAppSettings myId={me.id} />
          {me.isPlatformAdmin && <WecomSettings organizations={await portalOrganizations()} />}
          <UserModuleSettings key={`users-${company}`} company={company} />
          <FeatureSettings key={`features-${company}`} company={company} />
          <OrderEntrySettings key={`orders-${company}`} company={company} />
          {(['ITM', 'BOM', 'EXT', 'LOC'] as const).map(kind => (
            <DataEntrySettings key={`${kind}-${company}`} kind={kind} company={company} />
          ))}
          <CompanyProfileSettings key={`profile-${company}`} company={company} />
          <LogisticsSettings key={`logistics-${company}`} company={company} />
          <ComplianceSettings key={`compliance-${company}`} company={company} />
          <FxScheduleSettings />
          <System />
          {me.isPlatformAdmin && <DemoSettings />}
          {me.isSuperAdmin && <SuperAdminSettings />}
        </div>
      </SettingsVisit>
    </div>
  )
}
