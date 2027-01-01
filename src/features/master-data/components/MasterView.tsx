import type { ReactNode } from 'react'
import Link from '@/shared/lib/nav'
import { getMe } from '@/infra/session/me'
import MasterTables from './MasterTables'

const viewerOf = (me: Awaited<ReturnType<typeof getMe>>) => ({
  tenant_id: me?.tenant_id || '',
  organization_name: me?.organization_name || '',
  role: me?.portal_role || null,
  isSuperAdmin: !!me?.isSuperAdmin,
  isPlatformAdmin: !!me?.isPlatformAdmin,
})

/** A page that shows a chosen set of Master Data tables (Items, Locations, Parties, or all of Master Data). */
export default async function MasterView({
  title,
  color,
  only,
  note,
  searchParams,
  above,
}: {
  title: string
  color: string
  only?: string[]
  note?: string
  searchParams?: { t?: string; q?: string }
  /** Stands between the title and the lists */
  above?: ReactNode
}) {
  const me = await getMe()
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>
      <div
        style={{
          padding: '12px 24px',
          borderBottom: '1px solid var(--byk-border)',
          background: 'var(--byk-bg)',
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
          fontFamily: "'Poppins',sans-serif",
          fontSize: 12,
          color: 'var(--byk-dim)',
          letterSpacing: '0.03em',
        }}
      >
        <Link href="/admin" style={{ color: 'var(--byk-dim)', textDecoration: 'none' }}>
          ADMIN
        </Link>
        <span>/</span>
        <span style={{ color }}>{title}</span>
        {note && (
          <span
            style={{
              marginInlineStart: 'auto',
              letterSpacing: '0.01em',
              fontFamily: "'Poppins',sans-serif",
              fontSize: 13,
            }}
          >
            {note}
          </span>
        )}
      </div>
      {above}
      <MasterTables only={only} initial={searchParams?.t} initialQ={searchParams?.q} me={viewerOf(me)} />
    </div>
  )
}
