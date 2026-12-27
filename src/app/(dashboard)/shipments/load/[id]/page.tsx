import { notFound } from 'next/navigation'
import { createClient } from '@/infra/supabase/server'
import { LoadForm, type Load } from '@/features/shipments/load'
import { loadOf } from '@/features/shipments/pages'
import { found, recordOf } from '@/shared/lib/answers'
import { Crumbs, PageName } from '@/shared/ui/PageParts'
import { Sign } from '@/shared/ui/Sign'

export default async function LoadedPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params
  const load = recordOf<Load>(found(await loadOf(await createClient(), id)))
  if (!load) notFound()
  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <Crumbs
        above={[
          ['/shipments', 'SHIPMENTS'],
          ['/shipments/load', 'NEW SHIPMENT'],
        ]}
        here="THE SERVICE PROVIDER"
        color="#129AF1"
      />
      <PageName icon={<Sign name="quote-comparison" size={30} />} sub={load.requests.map(r => r.ref).join(', ')}>
        THE SERVICE PROVIDER
      </PageName>
      <div style={{ marginTop: 20 }}>
        <LoadForm load={load} />
      </div>
    </div>
  )
}
