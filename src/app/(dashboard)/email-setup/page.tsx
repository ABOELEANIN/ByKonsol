import { redirect } from 'next/navigation'
import { getMe } from '@/infra/session/me'
import { EmailSetupClient } from '@/features/messaging/emailSetup'

export default async function EmailSetupPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  const isCompanyAdmin = me.portal_role === 'logistics_manager' || me.portal_role === 'stakeholder_admin'
  return (
    <EmailSetupClient
      companyId={me.tenant_id}
      companyName={me.organization_name}
      isCompanyAdmin={isCompanyAdmin}
      myEmail={me.email}
    />
  )
}
