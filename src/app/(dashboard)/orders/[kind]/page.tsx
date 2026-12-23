import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/infra/supabase/server'
import { getMe } from '@/infra/session/me'
import { OrdersClient } from '@/features/orders'
import { companyRows } from '@/infra/session/companies'
import { needed } from '@/shared/lib/answers'
import { canEditOrders, masterIncoterms, masterUoms } from '@/features/orders/pages'

export default async function OrdersPage(props: { params: Promise<{ kind: string }> }) {
  const params = await props.params
  const kind = params.kind === 'purchase' ? 'PO' : params.kind === 'sales' ? 'SO' : null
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
      canEdit={!!needed(edit)}
      isManager={me.isPlatformAdmin || me.portal_role === 'logistics_manager' || me.portal_role === 'stakeholder_admin'}
      isPlatform={me.isPlatformAdmin}
      myCompany={me.tenant_id}
      companyName={me.organization_name}
      companies={(needed(companies) || []).map(c => ({ id: c.id ?? '', name: c.name ?? '', tax_id: c.tax_id ?? '' }))}
      incoterms={(needed(inc) || []).map(i => ({ code: i.code ?? '', name: i.name ?? '' }))}
      uoms={(needed(uom) || [])
        .filter(u => (u.use || '').trim().toLowerCase() !== 'charge')
        .map(u => ({ code: u.code ?? '', name: u.name ?? '' }))}
    />
  )
}
