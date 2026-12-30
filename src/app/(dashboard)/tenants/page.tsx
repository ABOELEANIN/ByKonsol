import { ListCard, PageName } from '@/shared/ui/PageParts'
import type { Db } from '@/infra/supabase/types'
import { createClient } from '@/infra/supabase/server'
import { companyRows } from '@/infra/session/companies'
import { needed } from '@/shared/lib/answers'
import { When } from '@/shared/ui/TimeZone'

const tenantsOf = (supabase: Db) =>
  companyRows(supabase)
    .select('*')
    .neq('account_type', 'none')
    .order('is_platform', { ascending: false })
    .order('name', { ascending: true })

type Tenant = NonNullable<Awaited<ReturnType<typeof tenantsOf>>['data']>[number]
function TenantRow({ t }: { t: Tenant }) {
  return (
    <tr style={{ borderBottom: '1px solid var(--byk-border)' }}>
      <td style={{ padding: '10px 14px' }}>
        <div
          style={{
            fontFamily: "'Poppins',sans-serif",
            fontWeight: 600,
            fontSize: 14,
            color: 'var(--byk-text)',
          }}
        >
          {t.name}
        </div>
        <div
          style={{
            fontFamily: "'Poppins',sans-serif",
            fontSize: 12,
            color: 'var(--byk-dim)',
            marginTop: 2,
          }}
        >
          {t.id?.slice(0, 8)}...
        </div>
      </td>
      <td
        style={{
          padding: '10px 14px',
          fontFamily: "'Poppins',sans-serif",
          fontSize: 13,
          color: '#4754E8',
          letterSpacing: '0.03em',
        }}
      >
        {(t as { slug?: string }).slug || '—'}
      </td>
      <td style={{ padding: '10px 14px' }}>
        <span
          style={{
            border: '1px solid var(--byk-muted)',
            color: '#129AF1',
            borderRadius: 3,
            padding: '2px 7px',
            fontFamily: "'Poppins',sans-serif",
            fontSize: 12,
            letterSpacing: '0.03em',
          }}
        >
          {t.plan || 'STANDARD'}
        </span>
      </td>
      <td style={{ padding: '10px 14px' }}>
        <span
          style={{
            color: t.is_active ? '#22C55E' : 'var(--byk-dim)',
            fontFamily: "'Poppins',sans-serif",
            fontSize: 12,
          }}
        >
          {t.is_active ? '● ACTIVE' : '○ INACTIVE'}
        </span>
      </td>
      <td
        style={{
          padding: '10px 14px',
          fontFamily: "'Poppins',sans-serif",
          fontSize: 12,
          color: 'var(--byk-dim)',
        }}
      >
        <When at={t.created_at} day />
      </td>
    </tr>
  )
}

export default async function TenantsPage() {
  const supabase = await createClient()
  const tenants = needed(await tenantsOf(supabase))
  const all = tenants || []

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <div style={{ marginBottom: 24 }}>
        <PageName sub={`${all.length} TENANT${all.length !== 1 ? 'S' : ''}`}>TENANTS</PageName>
      </div>

      <ListCard none="NO TENANTS FOUND" empty={!all.length} head={['NAME', 'SLUG', 'PLAN', 'STATUS', 'CREATED']}>
        {all.map(t => (
          <TenantRow key={t.id} t={t} />
        ))}
      </ListCard>
    </div>
  )
}
