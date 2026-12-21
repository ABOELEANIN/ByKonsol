import { getMe } from '@/infra/session/me'
import { NavMenuEditor } from '@/features/navigation/menuEditor'

export const dynamic = 'force-dynamic'

export default async function MenuLayoutPage() {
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
        The menu layout is only for the Portal Super Admin.
      </div>
    )
  }
  return <NavMenuEditor />
}
