'use client'
// Settings page, Portal Super Admin only: whose ORDER ENTRY, COMPLIANCE, DOCUMENT SETTINGS and MAIL cards are shown.
// The choice is in the address (?company=<id>), so a reload or a shared link keeps it.
import { useTransition } from 'react'
import { usePathname, useRouter } from '@/shared/lib/nav'

const pop = "'Poppins',sans-serif"

export default function SettingsOrganization({
  organizations,
  company,
}: {
  organizations: { id: string; name: string }[]
  company: string
}) {
  const router = useRouter()
  const path = usePathname()
  const [busy, start] = useTransition()
  return (
    <div
      style={{
        gridColumn: '1 / -1',
        display: 'flex',
        gap: 12,
        alignItems: 'center',
        flexWrap: 'wrap',
        marginBottom: 24,
      }}
    >
      <span style={{ fontFamily: pop, fontSize: 12, color: 'var(--byk-sub)', letterSpacing: '0.03em' }}>
        ORGANIZATION
      </span>
      <select
        aria-label="Organization"
        value={company}
        disabled={busy}
        onChange={e => {
          const id = e.target.value
          start(() => router.replace(path + '?company=' + encodeURIComponent(id), { scroll: false }))
        }}
        style={{
          background: 'var(--byk-surface)',
          color: 'var(--byk-text)',
          border: '1px solid var(--byk-border)',
          borderRadius: 6,
          padding: '7px 10px',
          fontFamily: pop,
          fontSize: 13,
          maxWidth: '100%',
        }}
      >
        {organizations.map(o => (
          <option key={o.id} value={o.id} translate="no">
            {o.name}
          </option>
        ))}
      </select>
      <span style={{ fontFamily: pop, fontSize: 12, color: 'var(--byk-dim)' }}>
        Order entry, compliance, document settings and mail are shown and changed for this organization.
      </span>
    </div>
  )
}
