import { redirect } from '@/infra/http/open'
import { getMe } from '@/infra/session/me'
import { PartnerDataClient } from '@/features/partners/partnerData'

// A partner company's portal admin keeps its branches, departments and users in each customer's Master Data
export default async function PartnerDataPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  if (me.portal_role !== 'stakeholder_admin' || me.company_type !== 'stakeholder') {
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
        This page is for the portal admin of an external organization. It is where an external organization keeps its
        own branches, departments and contact people for the organizations it works with.
      </div>
    )
  }
  return <PartnerDataClient companyName={me.organization_name} />
}
