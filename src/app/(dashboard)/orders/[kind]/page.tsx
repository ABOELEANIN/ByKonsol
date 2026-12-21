import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/infra/supabase/server'
import { getMe } from '@/infra/session/me'
import { OrdersClient } from '@/features/orders'
import { companyRows } from '@/infra/session/companies'

export default async function OrdersPage(props: { params: Promise<{ kind: string }> }) {
  const params = await props.params
  const kind = params.kind === 'purchase' ? 'PO' : params.kind === 'sales' ? 'SO' : null
  if (!kind) notFound()
  const me = await getMe()
  if (!me) redirect('/login')
  const supabase = await createClient()
  const [{ data: canEdit }, inc, uom, companies] = await Promise.all([
    supabase.rpc('fn_can_edit_orders', { p_kind: kind }),
    supabase.rpc('fn_master_incoterms'),
    supabase.rpc('fn_master_uoms'),
    me.isPlatformAdmin
      ? companyRows(supabase).select('id,name,tax_id').in('account_type', ['client', 'partner']).order('name')
      : Promise.resolve({ data: [] }),
  ])
  return (
    <OrdersClient
      kind={kind}
      canEdit={!!canEdit}
      isManager={me.isPlatformAdmin || me.portal_role === 'logistics_manager' || me.portal_role === 'stakeholder_admin'}
      isPlatform={me.isPlatformAdmin}
      myCompany={me.tenant_id}
      companyName={me.company_name}
      companies={(companies.data || []) as any[]}
      incoterms={(inc.data || []) as any[]}
      uoms={((uom.data || []) as any[])
        .filter(u => (u.use || '').trim().toLowerCase() !== 'charge')
        .map(u => ({ code: u.code, name: u.name }))}
    />
  )
}
