import { incotermLabel } from '@/shared/lib/incoterms'
import { notFound } from 'next/navigation'
import { createClient } from '@/infra/supabase/server'
import { ComparisonLater, type Comparison } from '@/features/shipments/comparison'
import { tenderComparison } from '@/features/shipments/pages'
import { found, recordOf } from '@/shared/lib/answers'
import { MODULE_COLORS } from '@/shared/lib/modules'
import { Crumbs, PageName } from '@/shared/ui/PageParts'
import { Sign } from '@/shared/ui/Sign'

export default async function ComparisonPage(props: { params: Promise<{ id: string; tender: string }> }) {
  const { id, tender } = await props.params
  const comparison = recordOf<Comparison>(found(await tenderComparison(await createClient(), tender)))
  if (!comparison || comparison.shipment.id !== id) notFound()
  const { shipment: s } = comparison
  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <Crumbs
        above={[
          ['/shipments', 'SHIPMENTS'],
          [`/shipments/${id}`, s.ref || id.slice(0, 8).toUpperCase()],
          [`/shipments/${id}?tab=BOOKING#shipment-tender`, 'THE TENDER'],
        ]}
        here="THE COMPARISON"
        color={MODULE_COLORS[s.module] || '#129AF1'}
      />
      <PageName
        icon={<Sign name="quote-comparison" size={30} />}
        sub={[comparison.no, s.ref, s.mot, incotermLabel(s.incoterm)].filter(Boolean).join(' · ')}
      >
        THE COMPARISON
      </PageName>
      <div style={{ marginTop: 20 }}>
        <ComparisonLater comparison={comparison} />
      </div>
    </div>
  )
}
