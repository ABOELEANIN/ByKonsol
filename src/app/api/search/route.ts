import type { AnyDb } from '@/infra/supabase/types'
import { NextResponse } from 'next/server'
import type { Json } from '@/infra/supabase/database.types'
import { refuse } from '@/infra/http/refuse'
import { getMe, type PortalRole } from '@/infra/session/me'
import { ROLE_LABELS } from '@/shared/lib/roleLabel'
import { createAdminClient } from '@/infra/supabase/admin'
import { readQuery, text } from '@/infra/http/input'
import { unread } from '@/shared/lib/answers'
import { orgTypeLabel } from '@/shared/lib/orgType'
import { companyRows } from '@/infra/session/companies'
import {
  listIds,
  findListRows,
  findPeople,
  findInvites,
  findShipments,
  findTemplates,
  findDepartments,
  findEmails,
  findPurchaseOrders,
  findSalesOrders,
} from '@/features/navigation/api'

export const dynamic = 'force-dynamic'

export type SearchHit = { type: string; id: string; title: string; sub?: string; href: string }

type Found = { type: string; id: string | null; title: string | null; sub?: string; href: string }

/** What was typed, with only the characters that are safe inside a PostgREST or() filter. */
const wordsOf = (req: Request) =>
  readQuery(req, { q: text })
    .q.replace(/[,()*%\\"']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)

const N = 6 // of each list
const NO_LIST = '00000000-0000-0000-0000-000000000000'

/** Asks every list at the same moment. */
async function askLists(db: AnyDb, q: string) {
  const like = `%${q}%`
  const or = (cols: string[]) => cols.map(c => `${c}.ilike.${like}`).join(',')
  // Items, Locations and Parties live in Master Data
  const { data: mdt } = await listIds(db)
  const tid = new Map((mdt || []).map(t => [t.code, t.id]))
  const md = (code: string, cols: string[]) =>
    findListRows(
      db,
      tid.get(code) || NO_LIST,
      [`row_key.ilike.${like}`, ...cols.map(c => `data->>${c}.ilike.${like}`)].join(','),
      N,
    )
  const [companies, users, invites, ships, partners, locs, items, tpls, depts, mails, pos, sos] = await Promise.all([
    companyRows(db)
      .select('id,name,tax_id,company_type,is_platform')
      .neq('account_type', 'none')
      .or(or(['name', 'tax_id']))
      .limit(N),
    findPeople(db, or(['full_name', 'username', 'email']), N),
    findInvites(db, like, N),
    findShipments(db, or(['reference', 'description']), N),
    md('PRT', ['PRT_NAME', 'NAME_AR', 'SHORT_CODE', 'TAX_ID']),
    md('LOC', ['LOC_NAME', 'CITY']),
    md('ITM', ['ITM_DESC', 'BARCODE', 'HSC_CODE']),
    findTemplates(db, or(['name', 'description']), N),
    findDepartments(db, like, N),
    findEmails(db, or(['subject', 'from_address']), N),
    findPurchaseOrders(db, like, N),
    findSalesOrders(db, like, N),
  ])
  return { companies, users, invites, ships, partners, locs, items, tpls, depts, mails, pos, sos }
}
type Lists = Awaited<ReturnType<typeof askLists>>
type RowOf<K extends keyof Lists> = NonNullable<Lists[K]['data']>[number]

/** The names of the organizations that people, shipments and orders belong to. */
async function namesOf(db: AnyDb, l: Lists) {
  const rows = <T>(x: { data: T[] | null }) => x.data || []
  const orders = [...rows(l.pos), ...rows(l.sos)]
  const tenants = [...rows(l.users), ...rows(l.ships), ...rows(l.partners), ...orders].map(r => r.tenant_id)
  const owners = [...rows(l.invites), ...rows(l.depts)].map(r => r.organization_id)
  const ids = new Set([...tenants, ...owners, ...orders.map(o => o.party_organization_id)])
  const known = [...ids].filter((x): x is string => !!x)
  const { data } = known.length ? await companyRows(db, known).select('id,name') : { data: [] }
  const names = new Map((data || []).map(t => [t.id, t.name ?? '']))
  return (id: string | null) => (id && names.get(id)) || ''
}
type NameOf = Awaited<ReturnType<typeof namesOf>>

const join = (...p: (string | null | undefined)[]) => p.filter(Boolean).join(' · ')
const role = (r: string | null) => (r ? ROLE_LABELS[r as PortalRole] || r : '')
/** one text value of a Master Data row (md.mdx_rows data jsonb) */
const val = (d: Json | null, k: string) => {
  const v = d && typeof d === 'object' && !Array.isArray(d) ? d[k] : undefined
  return v == null ? undefined : String(v)
}
const enc = (x: string | null) => encodeURIComponent(x ?? '')

const orderHit =
  (type: string, page: string, co: NameOf) =>
  (o: RowOf<'pos'> | RowOf<'sos'>): Found => ({
    type,
    id: o.id,
    title: o.order_no,
    sub: join(co(o.party_organization_id), co(o.tenant_id), o.order_date),
    href: `/orders/${page}?q=${enc(o.order_no)}`,
  })

/** How a row of each list is shown, in the order of the answer. */
const hitsOf = (l: Lists, co: NameOf): Found[] => [
  ...(l.companies.data || []).map(c => ({
    type: 'Organization',
    id: c.id,
    title: c.name,
    sub: join(orgTypeLabel(c.is_platform ? 'platform' : c.company_type), c.tax_id),
    href: `/platform/organizations?company=${c.id}`,
  })),
  ...(l.users.data || []).map(u => ({
    type: 'Person',
    id: u.id,
    title: u.full_name,
    sub: join(role(u.portal_role), co(u.tenant_id), u.username || u.email, u.removed_at ? 'REMOVED' : ''),
    href: `/admin/access?user=${u.id}`,
  })),
  ...(l.invites.data || []).map(i => ({
    type: 'Person',
    id: `i-${i.id}`,
    title: i.full_name,
    sub: join(role(i.portal_role), co(i.organization_id), 'AWAITING LOGIN'),
    href: `/admin/access?company=${i.organization_id}&q=${enc(i.full_name)}`,
  })),
  ...(l.ships.data || []).map(s => ({
    type: 'Shipment',
    id: s.id,
    title: s.reference || 'Shipment',
    sub: join(s.description, co(s.tenant_id), s.status),
    href: `/shipments/${s.id}`,
  })),
  ...(l.pos.data || []).map(orderHit('Purchase order', 'purchase', co)),
  ...(l.sos.data || []).map(orderHit('Sales order', 'sales', co)),
  ...listHits(l, co),
  ...(l.tpls.data || []).map(t => ({
    type: 'Process',
    id: t.id,
    title: t.name,
    sub: t.description || undefined,
    href: `/templates/${t.id}`,
  })),
  ...(l.depts.data || []).map(d => ({
    type: 'Department',
    id: d.id,
    title: d.name,
    sub: co(d.organization_id),
    href: `/organisation#${d.id}`,
  })),
  ...(l.mails.data || []).map(m => ({
    type: 'Email',
    id: m.id,
    title: m.subject || '(no subject)',
    sub: m.from_address || undefined,
    href: `/inbox?thread=${m.id}`,
  })),
]

/** The rows of the Master Data lists. */
const listHits = (l: Lists, co: NameOf): Found[] => [
  ...(l.partners.data || []).map(p => ({
    type: 'External organization',
    id: `prt-${p.tenant_id}-${p.row_key}`,
    title: val(p.data, 'PRT_NAME') || p.row_key,
    sub: join(p.row_key, co(p.tenant_id), val(p.data, 'PRT_TYPE'), val(p.data, 'CNT_CODE'), val(p.data, 'TAX_ID')),
    href: `/external-organizations?company=${p.tenant_id}&q=${enc(p.row_key)}`,
  })),
  ...(l.locs.data || []).map(x => ({
    type: 'Location',
    id: `loc-${x.row_key}`,
    title: val(x.data, 'LOC_NAME') || x.row_key,
    sub: join(x.row_key, val(x.data, 'CITY'), val(x.data, 'CNT_CODE')),
    href: `/admin/locations?t=LOC&q=${enc(x.row_key)}`,
  })),
  ...(l.items.data || []).map(i => ({
    type: 'Goods/service',
    id: `itm-${i.row_key}`,
    title: val(i.data, 'ITM_DESC') || i.row_key,
    sub: join(i.row_key, val(i.data, 'HSC_CODE') && `HS ${val(i.data, 'HSC_CODE')}`, val(i.data, 'BASE_UOM')),
    href: `/admin/goods&services?t=ITM&q=${enc(i.row_key)}`,
  })),
]

/** Portal-wide search for the Portal Super Admin and Portal Admins: companies, people, shipments, master data, processes and email. */
export async function GET(req: Request) {
  const me = await getMe()
  if (!me) return refuse('Not signed in', 401)
  if (!me.isPlatformAdmin) return refuse('Portal search is for the Portal Super Admin and Portal Admins', 403)
  const q = wordsOf(req)
  if (q.length < 2) return NextResponse.json({ hits: [] })

  const db = createAdminClient()
  const lists = await askLists(db, q)
  const hits: SearchHit[] = hitsOf(lists, await namesOf(db, lists)).map(h => ({
    ...h,
    id: h.id ?? '',
    title: h.title ?? '',
  }))
  // Nothing found is only said when every list could be read
  const why = unread(...Object.values(lists))
  return why && !hits.length ? refuse(why, 503) : NextResponse.json({ hits })
}
