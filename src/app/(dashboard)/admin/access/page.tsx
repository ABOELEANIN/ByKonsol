import { redirect } from 'next/navigation'
import { createClient } from '@/infra/supabase/server'
import { getMe } from '@/infra/session/me'
import { UsersLoginsClient, type ULCompany, type ULInvite, type ULUser } from '@/features/company/access'
import { companyRows } from '@/infra/session/companies'

export default async function AccessPage() {
  const me = await getMe()
  if (!me) redirect('/login')

  const head = (title: string, sub: string) => (
    <div style={{ marginBottom: 22 }}>
      <div
        style={{
          fontFamily: "'Poppins',sans-serif",
          fontSize: 12,
          color: 'var(--byk-dim)',
          letterSpacing: '0.03em',
          marginBottom: 4,
        }}
      >
        {me.company_name.toUpperCase()}
      </div>
      <h1
        style={{
          margin: 0,
          fontFamily: "'Poppins',sans-serif",
          fontWeight: 700,
          fontSize: 20,
          color: 'var(--byk-text)',
          letterSpacing: '0.01em',
        }}
      >
        {title}
      </h1>
      <div
        style={{
          fontFamily: "'Poppins',sans-serif",
          fontSize: 12,
          color: 'var(--byk-dim)',
          letterSpacing: '0.03em',
          marginTop: 4,
        }}
      >
        {sub}
      </div>
    </div>
  )

  // Company managers manage their own company's people on the Organisation page
  if (!me.isPlatformAdmin) redirect('/organisation')

  // Platform admins: every company, with its people nested underneath
  const supabase = await createClient()
  const [c, u, i, d] = await Promise.all([
    companyRows(supabase)
      .select('id, name, company_type, is_platform, is_active, tax_id')
      .neq('account_type', 'none')
      .order('is_platform', { ascending: false })
      .order('name'),
    supabase
      .from('users')
      .select(
        'id, full_name, username, email, tenant_id, portal_role, is_active, is_protected, must_change_password, removed_at, department_id',
      )
      .order('full_name'),
    supabase
      .from('portal_invites')
      .select('id, full_name, company_id, portal_role, email, username')
      .is('accepted_at', null)
      .order('full_name'),
    supabase.from('departments').select('id, name'),
  ])
  const users = (u.data || []) as ULUser[]
  const invites = (i.data || []) as ULInvite[]
  const companies = (c.data || []) as ULCompany[]
  const awaiting = invites.length
  const live = users.filter(x => !x.removed_at).length

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      {head('USERS & LOGINS', `${companies.length} COMPANIES · ${live} USERS · ${awaiting} AWAITING LOGIN`)}
      <UsersLoginsClient
        companies={companies}
        users={users}
        invites={invites}
        departments={d.data || []}
        viewerId={me.id}
        viewerCompany={me.tenant_id}
      />
    </div>
  )
}
