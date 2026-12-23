import { createClient } from '@/infra/supabase/server'
import { getMe } from '@/infra/session/me'
import { notFound } from 'next/navigation'
import { StakeholderForm } from '@/features/partners/form'
import { found } from '@/shared/lib/answers'
import { companyRows } from '@/infra/session/companies'

export default async function EditStakeholderPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const supabase = await createClient()
  const me = await getMe()
  const TENANT_ID = me?.tenant_id || ''
  const stakeholder = found(
    await companyRows(supabase, [params.id])
      .select('id, name, tax_id, country_code, contact_email, contact_phone, is_active')
      .maybeSingle(),
  )
  if (!stakeholder) notFound()
  if (!me?.isPlatformAdmin) {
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
        This is the shared record of {stakeholder.name}, used by every organization that works with it, so only a Portal
        Admin can change it. Use EDIT in your External Organizations list to change how it appears for your
        organization.
      </div>
    )
  }

  return (
    <div style={{ padding: '24px 32px', maxWidth: 800 }}>
      <div style={{ marginBottom: 24 }}>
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
          EDIT EXTERNAL ORGANIZATION
        </h1>
        <div
          style={{ fontFamily: "'Poppins',sans-serif", fontSize: 12, color: 'var(--byk-dim)', letterSpacing: '0.03em' }}
        >
          {stakeholder.name}
        </div>
      </div>
      <StakeholderForm stakeholder={stakeholder} tenantId={TENANT_ID} />
    </div>
  )
}
