import { getMe } from '@/lib/me'

// Parties, Master Data, Change Log and Tools are for the Portal Super Admin only.
export default async function AdminOnlyLayout({ children }: { children: React.ReactNode }) {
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
        This page is for the Portal Super Admin only. Parties and departments follow your Partners and Departments
        automatically; for anything else in master data, ask the Portal Super Admin.
      </div>
    )
  }
  return <>{children}</>
}
