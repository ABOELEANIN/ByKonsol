import { redirect } from 'next/navigation'
import { createClient } from '@/infra/supabase/server'
import { getMe } from '@/infra/session/me'
import { UsersLoginsClient, type ULCompany, type ULInvite, type ULUser } from '@/features/company/access'
import { companyRows } from '@/infra/session/companies'
import { allUsers, departmentNames, openInvites } from '@/features/company/pages'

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
      .order('company_type') // clients before the thousands of partners: at most 1,000 rows come back
      .order('name'),
    allUsers(supabase),
    openInvites(supabase),
    departmentNames(supabase),
  ])
  const users = (u.data || []) as ULUser[]
  const invites = (i.data || []) as ULInvite[]
  const companies = (c.data || []) as ULCompany[]
  const awaiting = invites.length
  const live = users.filter(x => !x.removed_at).length

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      {head('USERS & LOGINS', `${companies.length} ORGANIZATIONS · ${live} USERS · ${awaiting} AWAITING LOGIN`)}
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
