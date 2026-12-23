import { getMe } from '@/infra/session/me'

// Reports are for the people who run logistics: Portal Super Admin, Portal Admin and Portal Customer Logistics Manager.
export default async function ReportsLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe()
  const ok = me && ['super_admin', 'portal_admin', 'logistics_manager'].includes(me.portal_role || '')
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
        Reports are open to the Portal Super Admin, the Portal Admin and the Portal Customer Logistics Manager.
      </div>
    )
  }
  return <>{children}</>
}
