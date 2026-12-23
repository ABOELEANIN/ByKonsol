import { getMe } from '@/infra/session/me'

// Layout for pages that only the Portal Super Admin may open (admin/parties, master-data, change-log, tools).
export default async function SuperAdminOnlyLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe()
  if (!me?.isSuperAdmin) {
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
        This page is for the Portal Super Admin only. Parties and departments follow your External Organizations and
        Departments automatically; for anything else in master data, ask the Portal Super Admin.
      </div>
    )
  }
  return <>{children}</>
}
