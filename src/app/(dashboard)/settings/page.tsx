// ALL SETTINGS: every setting of a person and of the organization is a card here that opens and closes.
import { redirect } from '@/infra/http/open'
import { TimeZoneSettings } from '@/features/account/settings'
import { AppearanceCard } from '@/features/appearance'
import { DemoSettings, SuperAdminSettings } from '@/features/admin/settings'
import { FeatureSettings } from '@/features/company/features'
import { SettingsOrganization, UserModuleSettings } from '@/features/company/settings'
import { CompanyProfileSettings } from '@/features/company/profile'
import { ModuleSettings } from '@/features/customs/settings'
import { EmailSettings, WecomSettings, WhatsAppSettings } from '@/features/messaging/settings'
import { MapSettings, StatusSettings } from '@/features/my-map/settings'
import { getMe, mayUseMyMap } from '@/infra/session/me'
import { getSignedIn } from '@/infra/session/user'
import { PageHeader } from '@/shared/ui/kit'
import { SettingsVisit } from '@/shared/ui/SettingsCard'
import { Account, EntrySettings, System, pickedOrganization, portalOrganizations } from './parts'

// one card in a row; the groups in a card stand two in a row, and one where two do not fit
const GRID_CSS =
  '.byk-set2{padding:24px 32px;max-width:1280px}.byk-set2-groups{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:start;padding:16px 20px 20px}@media (max-width:900px){.byk-set2{padding:16px}.byk-set2-groups{grid-template-columns:minmax(0,1fr);padding:12px}}'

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
        <div>
          <Account user={user} />
          <TimeZoneSettings />
          <AppearanceCard />
          {mayUseMyMap(me) && <MapSettings superAdmin={me.isSuperAdmin} />}
          {me.isSuperAdmin && <StatusSettings />}
          <FeatureSettings
            key={`features-${company}`}
            company={company}
            channels={{
              email: (
                <EmailSettings
                  companyId={me.tenant_id}
                  companyName={me.organization_name}
                  isCompanyAdmin={mailAdmin}
                  myEmail={me.email}
                />
              ),
              whatsapp: <WhatsAppSettings myId={me.id} />,
              wecom: me.isPlatformAdmin && <WecomSettings organizations={await portalOrganizations()} />,
            }}
          />
          <UserModuleSettings key={`users-${company}`} company={company} />
          <EntrySettings company={company} admin={me.isPlatformAdmin} />
          <CompanyProfileSettings key={`profile-${company}`} company={company} />
          <ModuleSettings key={`modules-${company}`} company={company} />
          <System />
          {me.isPlatformAdmin && <DemoSettings />}
          {me.isSuperAdmin && <SuperAdminSettings />}
        </div>
      </SettingsVisit>
    </div>
  )
}
