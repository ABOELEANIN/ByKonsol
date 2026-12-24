import { FeatureSettings } from '@/features/company/features'
import { SettingsOrganization } from '@/features/company/settings'
import { ComplianceSettings } from '@/features/customs/settings'
import { OrderEntrySettings, SettingsCollapse } from '@/features/orders/settings'
import { FxScheduleSettings } from '@/features/master-data/settings'
import { getSignedIn } from '@/infra/session/user'
import { AppearanceCard } from '@/features/appearance'
import { Account, System, pickedOrganization } from './parts'

// Two-column card grid. The first <div> holds the built-in cards and is flattened into the grid
// (display: contents); its first card (the page title) spans both columns.
const GRID_CSS =
  '.byk-set2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:24px;align-items:start;padding:24px 32px;max-width:1280px}.byk-set2>div:first-of-type{display:contents}.byk-set2>div:first-of-type>*{margin-bottom:24px}.byk-set2>div:first-of-type>*:first-child{grid-column:1/-1}@media (max-width:900px){.byk-set2{grid-template-columns:minmax(0,1fr);padding:16px}}'

export default async function SettingsPage(props: { searchParams: Promise<{ company?: string }> }) {
  const { user } = await getSignedIn()
  const picked = await pickedOrganization((await props.searchParams).company)
  const company = picked?.company

  return (
    <div className="byk-set2">
      <style>{GRID_CSS}</style>
      <div>
        <div style={{ marginBottom: 28 }}>
          <h1
            style={{
              margin: '0 0 4px',
              fontFamily: "'Poppins',sans-serif",
              fontWeight: 700,
              fontSize: 20,
              color: 'var(--byk-text)',
              letterSpacing: '0.01em',
            }}
          >
            ALL SETTINGS
          </h1>
          <div
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontSize: 12,
              color: 'var(--byk-dim)',
              letterSpacing: '0.03em',
            }}
          >
            ACCOUNT & SYSTEM CONFIGURATION
          </div>
        </div>

        {picked && <SettingsOrganization {...picked} />}

        <Account user={user} />
        <System />
      </div>
      <AppearanceCard />
      <OrderEntrySettings key={`orders-${company}`} company={company} />
      <FxScheduleSettings />
      <ComplianceSettings key={`compliance-${company}`} company={company} />
      <FeatureSettings key={`features-${company}`} company={company} />
      <SettingsCollapse />
    </div>
  )
}
