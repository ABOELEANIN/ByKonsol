import { redirect } from '@/infra/http/open'
import { getMe } from '@/infra/session/me'
import { CustomsClient } from '@/features/customs'
import { wayAsked } from '@/features/customs/names'

// CUSTOMS (20 Dec 2026): import (ICD) and export (ECD) customs declarations + commercial invoices of the signed-in company.
// Shown only while the company's Logistics Manager has Customs switched ON in Settings.
type Asked = {
  shipment?: string | string[]
  declaration?: string | string[]
  regime?: string | string[]
  way?: string | string[]
}
const one = (v?: string | string[]) => (typeof v === 'string' && /^[0-9a-f-]{36}$/.test(v) ? v : undefined)

const code = (v?: string | string[]) => (typeof v === 'string' && /^[A-Z_]{2,20}$/.test(v) ? v : undefined)

export default async function CustomsPage(props: { searchParams: Promise<Asked> }) {
  const [me, asked] = await Promise.all([getMe(), props.searchParams])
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
  return (
    <CustomsClient
      key={wayAsked(asked.way)}
      way={wayAsked(asked.way)}
      companyName={me.organization_name}
      opened={{ shipment: one(asked.shipment), declaration: one(asked.declaration), regime: code(asked.regime) }}
    />
  )
}
