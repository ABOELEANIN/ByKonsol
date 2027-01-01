import { redirect } from '@/infra/http/open'
import { getMe } from '@/infra/session/me'
import { TruckRouteClient } from '@/features/my-map/truckRoute'

// TRUCK ROUTE (20 Dec 2026): truck distance, driving time and arrival estimate between two places,
// for local inbound / outbound (LIN / LOU) trucking. Uses the VALHALLA provider of API INTEGRATIONS.
export default async function TruckRoutePage() {
  const me = await getMe()
  if (!me) redirect('/login')
  const ok =
    me.isPlatformAdmin ||
    me.portal_role === 'logistics_manager' ||
    (me.portal_role === 'stakeholder_user' && me.company_type === 'customer')
  if (!ok) {
    return (
      <div
        style={{
          padding: '48px 32px',
          fontFamily: "'Poppins',sans-serif",
          color: 'var(--byk-sub)',
          fontSize: 15,
          maxWidth: 560,
          lineHeight: 1.6,
        }}
      >
        This page is for the Logistics Manager and the internal users of a Portal Customer organization.
      </div>
    )
  }
  return <TruckRouteClient companyName={me.organization_name || ''} />
}
