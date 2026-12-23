import { NextResponse } from 'next/server'
import type { Json } from '@/infra/supabase/database.types'
import { getMe, ROLE_LABELS, type PortalRole } from '@/infra/session/me'
import { createAdminClient } from '@/infra/supabase/admin'
import { orgTypeLabel } from '@/shared/lib/orgType'
import { companyRows } from '@/infra/session/companies'
import {
  departmentsTable,
  emailThreadsTable,
  mdxRowsTable,
  mdxTablesTable,
  portalInvitesTable,
  purchaseOrdersTable,
  salesOrdersTable,
  shipmentsTable,
  templatesTable,
  usersTable,
} from '@/features/navigation/api'

export const dynamic = 'force-dynamic'

export type SearchHit = { type: string; id: string; title: string; sub?: string; href: string }

/** Portal-wide search for the Portal Super Admin and Portal Admins: companies, people, shipments, master data, processes and email. */
export async function GET(req: Request) {
  const me = await getMe()
  if (!me) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  if (!me.isPlatformAdmin)
    return NextResponse.json(
      { error: 'Portal search is for the Portal Super Admin and Portal Admins' },
      { status: 403 },
    )

  // Keep only characters that are safe inside a PostgREST or() filter
  const raw = new URL(req.url).searchParams.get('q') || ''
  const q = raw
    .replace(/[,()*%\\"']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
  if (q.length < 2) return NextResponse.json({ hits: [] })
  const like = `%${q}%`
  const or = (cols: string[]) => cols.map(c => `${c}.ilike.${like}`).join(',')
  const db = createAdminClient()
  const N = 6

  // Items, Locations and Parties live in Master Data
  const { data: mdt } = await mdxTablesTable(db).select('id,code').in('code', ['ITM', 'LOC', 'PRT'])
  const tid = (c: string) => (mdt || []).find(t => t.code === c)?.id || '00000000-0000-0000-0000-000000000000'
  const md = (code: string, cols: string[]) =>
    mdxRowsTable(db)
      .select('row_key,data,tenant_id')
      .eq('table_id', tid(code))
      .or([`row_key.ilike.${like}`, ...cols.map(c => `data->>${c}.ilike.${like}`)].join(','))
      .limit(N)

  const [companies, users, invites, ships, stake, partners, locs, items, tpls, depts, mails, pos, sos] =
    await Promise.all([
      companyRows(db)
        .select('id,name,tax_id,company_type,is_platform')
        .neq('account_type', 'none')
        .or(or(['name', 'tax_id']))
        .limit(N),
      usersTable(db)
        .select('id,full_name,username,email,portal_role,tenant_id,removed_at')
        .or(or(['full_name', 'username', 'email']))
        .limit(N),
      portalInvitesTable(db)
        .select('id,full_name,company_id,portal_role')
        .is('accepted_at', null)
        .ilike('full_name', like)
        .limit(N),
      shipmentsTable(db)
        .select('id,reference,description,status,tenant_id')
        .or(or(['reference', 'description']))
        .limit(N),
      Promise.resolve({
        data: [] as {
          id: string
          name: string
          category: string | null
          country_code: string | null
          tax_id: string | null
        }[],
      }),
      md('PRT', ['PRT_NAME', 'NAME_AR', 'SHORT_CODE', 'TAX_ID']),
      md('LOC', ['LOC_NAME', 'CITY']),
      md('ITM', ['ITM_DESC', 'BARCODE', 'HSC_CODE']),
      templatesTable(db)
        .select('id,name,description')
        .or(or(['name', 'description']))
        .limit(N),
      departmentsTable(db).select('id,name,company_id').ilike('name', like).limit(N),
      emailThreadsTable(db)
        .select('id,subject,from_address')
        .or(or(['subject', 'from_address']))
        .order('last_message_at', { ascending: false })
        .limit(N),
      purchaseOrdersTable(db)
        .select('id,order_no,order_date,tenant_id,party_company_id')
        .ilike('order_no', like)
        .limit(N),
      salesOrdersTable(db).select('id,order_no,order_date,tenant_id,party_company_id').ilike('order_no', like).limit(N),
    ])

  /** one text value of a Master Data row (md.mdx_rows data jsonb) */
  const val = (d: Json | null, k: string) => {
    const v = d && typeof d === 'object' && !Array.isArray(d) ? d[k] : undefined
    return v == null ? undefined : String(v)
  }

  // Company names for people, invites, shipments and departments
  const ids = new Set<string>()
  const add = (id: string | null) => {
    if (id) ids.add(id)
  }
  for (const r of users.data || []) add(r.tenant_id)
  for (const r of invites.data || []) add(r.company_id)
  for (const r of ships.data || []) add(r.tenant_id)
  for (const r of depts.data || []) add(r.company_id)
  for (const r of partners.data || []) add(r.tenant_id)
  for (const r of [...(pos.data || []), ...(sos.data || [])]) {
    add(r.tenant_id)
    add(r.party_company_id)
  }
  const names = new Map<string, string>()
  if (ids.size) {
    const { data } = await companyRows(db, Array.from(ids)).select('id,name')
    for (const t of data || []) if (t.id) names.set(t.id, t.name ?? '')
  }
  const co = (id: string | null) => (id && names.get(id)) || ''
  const role = (r: string | null) => (r ? ROLE_LABELS[r as PortalRole] || r : '')
  const join = (...p: (string | null | undefined)[]) => p.filter(Boolean).join(' · ')

  const found: { type: string; id: string | null; title: string | null; sub?: string; href: string }[] = [
    ...(companies.data || []).map(c => ({
      type: 'Organization',
      id: c.id ?? '',
      title: c.name ?? '',
      sub: join(orgTypeLabel(c.is_platform ? 'platform' : c.company_type), c.tax_id),
      href: `/platform/organizations?company=${c.id}`,
    })),
    ...(users.data || []).map(u => ({
      type: 'Person',
      id: u.id,
      title: u.full_name,
      sub: join(role(u.portal_role), co(u.tenant_id), u.username || u.email, u.removed_at ? 'REMOVED' : ''),
      href: `/admin/access?user=${u.id}`,
    })),
    ...(invites.data || []).map(i => ({
      type: 'Person',
      id: `i-${i.id}`,
      title: i.full_name,
      sub: join(role(i.portal_role), co(i.company_id), 'AWAITING LOGIN'),
      href: `/admin/access?company=${i.company_id}&q=${encodeURIComponent(i.full_name)}`,
    })),
    ...(ships.data || []).map(s => ({
      type: 'Shipment',
      id: s.id,
      title: s.reference || 'Shipment',
      sub: join(s.description, co(s.tenant_id), s.status),
      href: `/shipments/${s.id}`,
    })),
    ...(pos.data || []).map(o => ({
      type: 'Purchase order',
      id: o.id,
      title: o.order_no,
      sub: join(co(o.party_company_id), co(o.tenant_id), o.order_date),
      href: `/orders/purchase?q=${encodeURIComponent(o.order_no)}`,
    })),
    ...(sos.data || []).map(o => ({
      type: 'Sales order',
      id: o.id,
      title: o.order_no,
      sub: join(co(o.party_company_id), co(o.tenant_id), o.order_date),
      href: `/orders/sales?q=${encodeURIComponent(o.order_no)}`,
    })),
    ...(stake.data || []).map(s => ({
      type: 'External organization',
      id: s.id,
      title: s.name,
      sub: join(s.category, s.country_code, s.tax_id),
      href: `/external-organizations/${s.id}`,
    })),
    ...(partners.data || []).map(p => ({
      type: 'External organization',
      id: `prt-${p.tenant_id}-${p.row_key}`,
      title: val(p.data, 'PRT_NAME') || p.row_key,
      sub: join(p.row_key, co(p.tenant_id), val(p.data, 'PRT_TYPE'), val(p.data, 'CNT_CODE'), val(p.data, 'TAX_ID')),
      href: `/external-organizations?company=${p.tenant_id}&q=${encodeURIComponent(p.row_key ?? '')}`,
    })),
    ...(locs.data || []).map(l => ({
      type: 'Location',
      id: `loc-${l.row_key}`,
      title: val(l.data, 'LOC_NAME') || l.row_key,
      sub: join(l.row_key, val(l.data, 'CITY'), val(l.data, 'CNT_CODE')),
      href: `/admin/locations?t=LOC&q=${encodeURIComponent(l.row_key ?? '')}`,
    })),
    ...(items.data || []).map(i => ({
      type: 'Goods/service',
      id: `itm-${i.row_key}`,
      title: val(i.data, 'ITM_DESC') || i.row_key,
      sub: join(i.row_key, val(i.data, 'HSC_CODE') && `HS ${val(i.data, 'HSC_CODE')}`, val(i.data, 'BASE_UOM')),
      href: `/admin/items?t=ITM&q=${encodeURIComponent(i.row_key ?? '')}`,
    })),
    ...(tpls.data || []).map(t => ({
      type: 'Process',
      id: t.id,
      title: t.name,
      sub: t.description || undefined,
      href: `/templates/${t.id}`,
    })),
    ...(depts.data || []).map(d => ({
      type: 'Department',
      id: d.id,
      title: d.name,
      sub: co(d.company_id),
      href: `/organisation#${d.id}`,
    })),
    ...(mails.data || []).map(m => ({
      type: 'Email',
      id: m.id,
      title: m.subject || '(no subject)',
      sub: m.from_address || undefined,
      href: `/inbox?thread=${m.id}`,
    })),
  ]
  const hits: SearchHit[] = found.map(h => ({ ...h, id: h.id ?? '', title: h.title ?? '' }))
  return NextResponse.json({ hits })
}
