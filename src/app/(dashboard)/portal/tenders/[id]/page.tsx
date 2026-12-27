import { notFound } from 'next/navigation'
import { createClient } from '@/infra/supabase/server'
import { myTender } from '@/features/shipments/pages'
import { RequestLater, type MyTender } from '@/features/shipments/tenders'
import { found, recordOf } from '@/shared/lib/answers'
import { Crumbs, PageName } from '@/shared/ui/PageParts'

export default async function TenderRequestPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params
  const request = recordOf<MyTender>(found(await myTender(await createClient(), id)))
  if (!request) notFound()
  return (
    <div style={{ padding: '24px 32px', maxWidth: 1200 }}>
      <Crumbs above={[['/portal', 'MY PORTAL']]} here={request.no} color="#129AF1" />
      <PageName sub={request.from}>{request.no}</PageName>
      <div style={{ marginTop: 20 }}>
        <RequestLater request={request} />
      </div>
    </div>
  )
}
