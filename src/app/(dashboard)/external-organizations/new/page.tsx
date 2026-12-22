import { createClient } from '@/infra/supabase/server'
import { getMe } from '@/infra/session/me'
import { redirect } from 'next/navigation'
import { StakeholderForm } from '@/features/partners/form'

export default async function NewStakeholderPage() {
  const supabase = await createClient()
  const me = await getMe()
  const TENANT_ID = me?.tenant_id || ''
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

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
          NEW EXTERNAL ORGANIZATION
        </h1>
        <div
          style={{ fontFamily: "'Poppins',sans-serif", fontSize: 12, color: 'var(--byk-dim)', letterSpacing: '0.03em' }}
        >
          ADD PARTY TO MASTER DATABASE
        </div>
      </div>
      <StakeholderForm tenantId={TENANT_ID} />
    </div>
  )
}
