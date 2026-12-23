import { redirect } from 'next/navigation'
import { getMe } from '@/infra/session/me'
import { CustomsClient } from '@/features/customs'

// CUSTOMS (20 Dec 2026): import (ICD) and export (ECD) customs declarations + commercial invoices of the signed-in company.
// Shown only while the company's Logistics Manager has Customs switched ON in Settings.
export default async function CustomsPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  const ok =
    me.isPlatformAdmin ||
    me.portal_role === 'logistics_manager' ||
    (me.portal_role === 'stakeholder_user' && me.company_type === 'customer')
  if (!ok) {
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
        This page is for the Logistics Manager and the internal users of a Portal Customer organization.
      </div>
    )
  }
  return <CustomsClient companyName={me.organization_name} />
}
