import { notFound } from 'next/navigation'
import { redirect } from '@/infra/http/open'
import { createClient } from '@/infra/supabase/server'
import { getMe } from '@/infra/session/me'
import { OrdersClient } from '@/features/orders'
import { companyRows } from '@/infra/session/companies'
import { needed } from '@/shared/lib/answers'
import { inIncotermOrder } from '@/shared/lib/incotermOptions'
import { canEditOrders, masterIncoterms, masterUoms } from '@/features/orders/pages'

const KINDS = new Map([
  ['purchase', 'PO' as const],
  ['sales', 'SO' as const],
])

export default async function OrdersPage(props: {
  params: Promise<{ kind: string }>
  searchParams: Promise<{ tab?: string }>
}) {
  const params = await props.params
  const { tab } = await props.searchParams
  const kind = KINDS.get(params.kind)
  if (!kind) notFound()
  const me = await getMe()
  if (!me) redirect('/login')
  const supabase = await createClient()
  const [edit, inc, uom, companies] = await Promise.all([
    canEditOrders(supabase, { p_kind: kind }),
    masterIncoterms(supabase),
    masterUoms(supabase),
    me.isPlatformAdmin
      ? companyRows(supabase).select('id,name,tax_id').in('account_type', ['customer', 'partner']).order('name')
      : Promise.resolve({ data: [], error: null }),
  ])
  return (
    <OrdersClient
      kind={kind}
      tab={tab ?? ''}
      canEdit={!!needed(edit)}
      isManager={me.isPlatformAdmin || ['logistics_manager', 'stakeholder_admin'].includes(me.portal_role || '')}
      isPlatform={me.isPlatformAdmin}
      myCompany={me.tenant_id}
      companyName={me.organization_name}
      companies={(needed(companies) || []).map(c => ({ id: c.id ?? '', name: c.name ?? '', tax_id: c.tax_id ?? '' }))}
      incoterms={inIncotermOrder((needed(inc) || []).map(i => ({ code: i.code ?? '', name: i.name ?? '' })))}
      uoms={(needed(uom) || [])
        .filter(u => (u.use || '').trim().toLowerCase() !== 'charge')
        .map(u => ({ code: u.code ?? '', name: u.name ?? '' }))}
    />
  )
}
