import { createClient } from '@/infra/supabase/server'
import { getMe } from '@/infra/session/me'
import { linesOf, NewShipmentForm } from '@/features/shipments/new'
import { myPartnerCompanies } from '@/features/shipments/pages'
import { needed, rowsOf } from '@/shared/lib/answers'

/** A row of public.fn_my_partner_companies_j. */
type PartnerLink = { organization_id: string; name: string | null; active: boolean | null }

type Search = { kind?: string; lines?: string | string[] }

export default async function NewShipmentPage(props: { searchParams: Promise<Search> }) {
  const asked = await props.searchParams
  const supabase = await createClient()
  const me = await getMe()
  const TENANT = me?.tenant_id || ''
  // Counterparties = this company's approved partners; the name comes from the partner's company record
  const links = needed(
    await myPartnerCompanies(supabase, {
      p_company: TENANT || null,
      p_types: ['VND', 'CUS'],
    }),
  )
  const counterparties = rowsOf<PartnerLink>(links)
    .filter(l => l.active)
    .map(l => ({ id: l.organization_id as string, name: (l.name || '') as string }))
    .filter(c => c.name)
    .sort((a, b) => a.name.localeCompare(b.name))

  return (
    <div style={{ padding: '28px 32px', maxWidth: 900 }}>
      <div style={{ marginBottom: 24 }}>
        <div
          style={{
            fontFamily: "'Poppins',sans-serif",
            fontWeight: 900,
            fontSize: 20,
            color: 'var(--byk-text)',
            letterSpacing: '0.03em',
          }}
        >
          NEW SHIPMENT
        </div>
        <div
          style={{
            fontFamily: "'Poppins',sans-serif",
            fontSize: 13,
            color: 'var(--byk-dim)',
            marginTop: 4,
            letterSpacing: '0.03em',
          }}
        >
          CREATE A NEW LOGISTICS SHIPMENT
        </div>
      </div>
      <div
        style={{
          height: 1,
          background: 'linear-gradient(90deg,#38BDF8,#6366F1,#A855F7)',
          marginBottom: 24,
          opacity: 0.4,
        }}
      />
      <NewShipmentForm
        counterparties={counterparties ?? []}
        start={{ kind: asked.kind === 'PO' ? 'PO' : 'SO', lines: linesOf(asked.lines) }}
      />
    </div>
  )
}
