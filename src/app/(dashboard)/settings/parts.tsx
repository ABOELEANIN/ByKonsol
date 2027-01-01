// Parts of the page with all settings: whose settings are shown, and the cards ENTRY SETTINGS, ACCOUNT and SYSTEM.
import { cache } from 'react'
import { DataEntrySettings } from '@/features/company/settings'
import { FxScheduleSettings } from '@/features/master-data/settings'
import { OrderEntrySettings } from '@/features/orders/settings'
import { companyRows } from '@/infra/session/companies'
import { getMe } from '@/infra/session/me'
import { getSignedIn } from '@/infra/session/user'
import { getEntryMode } from '@/shared/data/entryMode'
import { needed } from '@/shared/lib/answers'
import Link from '@/shared/lib/nav'
import { SettingsCard, SettingsGroups } from '@/shared/ui/SettingsCard'
import { When } from '@/shared/ui/TimeZone'

/** The organizations that use the portal; the others only stand in somebody's list. */
export const portalOrganizations = cache(async () => {
  const { supabase } = await getSignedIn()
  const rows = needed(
    await companyRows(supabase)
      .select('id, name, account_type')
      .in('account_type', ['customer', 'platform'])
      .order('name')
      .limit(1000),
  )
  return (rows || []).flatMap(o => (o.id && o.name ? [{ id: o.id, name: o.name }] : []))
})

/** The Portal Super Admin picks whose settings are shown: ByKONSOL or a Portal Customer. Everybody else has only their own. */
export async function pickedOrganization(asked: string | undefined) {
  const me = await getMe()
  if (!me?.isSuperAdmin) return null
  const organizations = await portalOrganizations()
  const company = organizations.find(o => o.id === asked)?.id ?? me.tenant_id
  return { organizations, company }
}

const entry = (kind: 'ITM' | 'BOM' | 'EXT' | 'LOC', company?: string) => (
  <DataEntrySettings key={`${kind}-${company}`} kind={kind} company={company} />
)
const ENTRY_GROUPS = [
  ...['sales-order-entry', 'purchase-order-entry', 'location-entry', 'bom-entry'],
  ...['external-organization-entry', 'exchange-rates', 'goods-entry'],
]
/** How data comes into the organization, one group for each kind, in the owner's order (docs/adr/0128). Each group shows itself
 *  only to who may change it; somebody who may change none does not see the card. */
export async function EntrySettings({ company, admin }: { company?: string; admin: boolean }) {
  const { supabase } = await getSignedIn()
  const answer = await getEntryMode(supabase, company ?? null)
  // what cannot be read is told by the groups
  if (!admin && !answer.error && !answer.data?.can_edit) return null
  return (
    <SettingsCard id="order-entry" icon="order-entry-settings" title="ENTRY SETTINGS" holds={ENTRY_GROUPS}>
      <div style={{ padding: '12px 20px', fontFamily: "'Poppins',sans-serif", fontSize: 12, color: 'var(--byk-dim)' }}>
        How data is entered in the organization: by hand, read from a source, or both. Open a group to choose.
      </div>
      <SettingsGroups>
        <OrderEntrySettings key={`orders-${company}`} company={company} />
        {entry('LOC', company)}
        {entry('BOM', company)}
        {entry('EXT', company)}
        <FxScheduleSettings />
        {entry('ITM', company)}
      </SettingsGroups>
    </SettingsCard>
  )
}

const row = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: '12px 20px',
  borderBottom: '1px solid var(--byk-border)',
}

const label = {
  fontFamily: "'Poppins',sans-serif",
  fontSize: 12,
  color: 'var(--byk-sub)',
  letterSpacing: '0.03em',
}

const link = { fontFamily: "'Poppins',sans-serif", fontSize: 13, color: '#129AF1' }

const value = {
  fontFamily: "'Poppins',sans-serif",
  fontSize: 14,
  color: 'var(--byk-text)',
}

export function Account({ user }: { user: Awaited<ReturnType<typeof getSignedIn>>['user'] }) {
  return (
    <SettingsCard id="account" icon="my-profile" title="ACCOUNT SETTINGS">
      <div style={row}>
        <span style={label}>EMAIL</span>
        <span style={value}>{user?.email}</span>
      </div>
      <div style={row}>
        <span style={label}>USER ID</span>
        <span style={{ ...value, fontFamily: "'Poppins',sans-serif", fontSize: 13, color: 'var(--byk-dim)' }}>
          {user?.id?.slice(0, 8)}...
        </span>
      </div>
      <div style={row}>
        <span style={label}>LAST SIGN IN</span>
        <span style={{ ...value, fontFamily: "'Poppins',sans-serif", fontSize: 13, color: 'var(--byk-sub)' }}>
          <When at={user?.last_sign_in_at} />
        </span>
      </div>
      <div style={{ ...row, borderBottom: 'none', justifyContent: 'flex-start', gap: 20, flexWrap: 'wrap' }}>
        <Link href="/profile" style={link}>
          MY PROFILE
        </Link>
        <Link href="/security" style={link}>
          TWO-STEP SIGN-IN
        </Link>
      </div>
    </SettingsCard>
  )
}

export function System() {
  return (
    <SettingsCard id="system" icon="system-settings" title="SYSTEM SETTINGS">
      <div style={row}>
        <span style={label}>PLATFORM</span>
        <span style={{ ...value, color: '#129AF1' }}>MyLogistics</span>
      </div>
      <div style={row}>
        <span style={label}>VERSION</span>
        <span style={{ ...value, fontFamily: "'Poppins',sans-serif", fontSize: 13, color: '#4754E8' }}>v1.0.0</span>
      </div>
      <div style={row}>
        <span style={label}>MODULES</span>
        <div style={{ display: 'flex', gap: 6 }}>
          {[
            ['FOU', '#129AF1'],
            ['FIN', '#8844F5'],
            ['LOU', '#22C55E'],
            ['LIN', '#F97316'],
          ].map(([m, c]) => (
            <span
              key={m}
              style={{
                background: c,
                color: 'var(--byk-bg)',
                borderRadius: 3,
                boxSizing: 'border-box',
                flex: 'none',
                width: 42, // the same for every module, also for the compliance badges copied from the first one
                padding: '2px 0',
                textAlign: 'center',
                fontFamily: "'Poppins',sans-serif",
                fontWeight: 900,
                fontSize: 11,
              }}
            >
              {m}
            </span>
          ))}
        </div>
      </div>
      <div style={{ ...row, borderBottom: 'none' }}>
        <span style={label}>DATABASE</span>
        <span style={{ ...value, fontFamily: "'Poppins',sans-serif", fontSize: 13, color: '#22C55E' }}>
          ● CONNECTED
        </span>
      </div>
    </SettingsCard>
  )
}
