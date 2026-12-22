'use client'
// Logistics Director: one combined view over all his companies, and "act as" the Logistics Manager of one of them.
// Platform admins see the Directors list here and choose each Director's companies. The database checks every call.
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/infra/supabase/client'
import { companiesOrders, companiesShipments } from '../data/reads'
import {
  actAsManagerStart,
  directorItemAdd,
  directorList,
  directorLocationAdd,
  directorLocations,
  directorMake,
  directorOverview,
  directorPartnerAdd,
  directorPeople,
  directorSetCompanies,
  directorTakeLm,
  itemsPage,
  partnerListV2,
} from '../data/director'
import { Btn, C, Input, exo, mono, errMsg } from '@/shared/ui/kit'
import { NoTaxId } from '@/shared/ui/NoTaxId'
import { taxAnswered } from '@/shared/lib/taxId'
import { companyRows } from '@/infra/session/companies'

const GOLD = '#EAB308'
type Co = {
  id: string
  name: string
  managers: string | null
  i_am_lm?: boolean
  partners: number
  items: number
  purchase_orders: number
  sales_orders: number
  shipments: number
  shipments_open: number
  in_transit: number
}
type Dir = {
  user_id: string
  full_name: string
  username: string | null
  home_id: string
  home: string
  companies: { id: string; name: string; is_lm?: boolean }[]
}
type Person = { id: string; full_name: string; username: string | null; portal_role: string | null; is_active: boolean }
const selS: CSSProperties = {
  background: C.bg,
  color: C.text,
  border: `1px solid ${C.border}`,
  borderRadius: 6,
  padding: '6px 10px',
  fontFamily: exo,
  fontSize: 13,
}
const lab: CSSProperties = {
  fontFamily: "'Poppins',sans-serif",
  fontSize: 11,
  letterSpacing: '0.08em',
  color: C.sec,
  textTransform: 'uppercase',
}
const card: CSSProperties = { background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: 16 }
const th: CSSProperties = {
  ...lab,
  textAlign: 'start',
  padding: '8px 10px',
  borderBottom: `1px solid ${C.border}`,
  whiteSpace: 'nowrap',
}
const td: CSSProperties = {
  fontFamily: exo,
  fontSize: 13,
  color: C.text,
  padding: '7px 10px',
  borderBottom: `1px solid ${C.border}`,
  verticalAlign: 'top',
}
const TABS = ['OVERVIEW', 'PARTNERS', 'ITEMS', 'LOCATIONS', 'PURCHASE ORDERS', 'SALES ORDERS', 'SHIPMENTS'] as const
type Tab = (typeof TABS)[number]

export default function DirectorClient({ isAdmin }: { isAdmin: boolean }) {
  return isAdmin ? <DirectorsAdmin /> : <DirectorDesk />
}

/* ---------------- Director layer ---------------- */
function DirectorDesk() {
  const [supabase] = useState(() => createClient())
  const router = useRouter()
  const [cos, setCos] = useState<Co[] | null>(null)
  const [co, setCo] = useState('')
  const [tab, setTab] = useState<Tab>('OVERVIEW')
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<any[]>([])
  const [total, setTotal] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const name = useMemo(() => Object.fromEntries((cos || []).map(c => [c.id, c.name])), [cos])

  const loadCos = useCallback(() => {
    directorOverview(supabase).then(({ data, error }: any) => {
      if (error) setMsg(errMsg(error))
      setCos((data || []) as Co[])
    })
  }, [supabase])
  useEffect(() => {
    loadCos()
  }, [loadCos])
  const [adding, setAdding] = useState(false)

  const load = useCallback(async () => {
    setMsg('')
    setRows([])
    setTotal(null)
    if (tab === 'OVERVIEW' || !cos) return
    setBusy(true)
    try {
      const ids = co ? [co] : cos.map(c => c.id)
      if (tab === 'PARTNERS') {
        const { data, error } = await partnerListV2(supabase, { p_company: co || null })
        if (error) throw error
        const s = q.trim().toLowerCase()
        const l = ((data || []) as any[]).filter(
          r =>
            !s ||
            String(r.name || '')
              .toLowerCase()
              .includes(s) ||
            String(r.key || '')
              .toLowerCase()
              .includes(s),
        )
        setTotal(l.length)
        setRows(l.slice(0, 500))
      } else if (tab === 'ITEMS') {
        const { data, error } = await itemsPage(supabase, {
          p_tenant: co || null,
          p_q: q.trim() || null,
          p_type: null,
          p_status: null,
          p_offset: 0,
          p_limit: 200,
        })
        if (error) throw error
        setTotal(data?.total ?? 0)
        setRows(data?.rows || [])
      } else if (tab === 'LOCATIONS') {
        const { data, error } = await directorLocations(supabase, {
          p_company: co || null,
          p_q: q.trim() || null,
        })
        if (error) throw error
        const l = data || []
        setTotal(l.length)
        setRows(l.slice(0, 500))
      } else if (tab === 'PURCHASE ORDERS' || tab === 'SALES ORDERS') {
        let r = companiesOrders(supabase, tab === 'PURCHASE ORDERS' ? 'purchase_orders' : 'sales_orders', ids)
        if (q.trim()) r = r.ilike('order_no', `%${q.trim()}%`)
        const { data, error, count } = await r.order('order_date', { ascending: false, nullsFirst: false }).limit(300)
        if (error) throw error
        setTotal(count ?? null)
        setRows(data || [])
      } else if (tab === 'SHIPMENTS') {
        let r = companiesShipments(supabase, ids)
        if (q.trim()) r = r.or(`reference.ilike.%${q.trim()}%,description.ilike.%${q.trim()}%`)
        const { data, error, count } = await r.order('created_at', { ascending: false }).limit(300)
        if (error) throw error
        setTotal(count ?? null)
        setRows(data || [])
      }
    } catch (e) {
      setMsg(errMsg(e))
    } finally {
      setBusy(false)
    }
  }, [supabase, tab, co, q, cos])
  useEffect(() => {
    const t = setTimeout(load, q ? 350 : 0)
    return () => clearTimeout(t)
  }, [load, q])

  async function actAsManager(id: string, to?: string) {
    setBusy(true)
    setMsg('')
    const { error } = await actAsManagerStart(supabase, { p_client: id })
    setBusy(false)
    if (error) {
      setMsg(errMsg(error))
      return
    }
    window.dispatchEvent(new Event('bykonsol-act-as'))
    router.push(to || '/home')
    router.refresh()
  }
  const work = (tenant: string, to: string) => (
    <Btn small variant="ghost" color={GOLD} disabled={busy} onClick={() => actAsManager(tenant, to)}>
      WORK ON IT
    </Btn>
  )
  const coCell = (t: string) => <td style={{ ...td, color: GOLD, whiteSpace: 'nowrap' }}>{name[t] || ''}</td>

  if (!cos) return <div style={{ ...lab, padding: 24 }}>LOADING…</div>
  return (
    <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 1400 }}>
      <div>
        <div style={{ ...lab, color: GOLD }}>LOGISTICS DIRECTOR</div>
        <div style={{ fontFamily: exo, fontSize: 22, fontWeight: 700, color: C.text, marginTop: 4 }}>
          My organizations
        </div>
        <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 6, lineHeight: 1.6, maxWidth: 820 }}>
          <span>All data of the organizations you direct, in one place.</span>{' '}
          <span>
            To work inside one organization, act as its Logistics Manager: you then see exactly what that Logistics
            Manager sees, until you press STOP.
          </span>
        </div>
      </div>
      {cos.length === 0 && (
        <div style={card}>
          <span style={{ fontFamily: exo, color: C.sec }}>
            No organizations are linked to you yet. Ask the Portal Super Admin to add your organizations.
          </span>
        </div>
      )}
      {cos.length > 0 && (
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={lab}>ORGANIZATION</span>
          <select
            aria-label="Organization"
            value={co}
            onChange={e => setCo(e.target.value)}
            style={{
              background: C.bg,
              color: C.text,
              border: `1px solid ${C.border}`,
              borderRadius: 6,
              padding: '7px 10px',
              fontFamily: exo,
              fontSize: 13,
            }}
          >
            <option value="">All my organizations</option>
            {cos.map(c => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {TABS.map(t => (
              <Btn
                key={t}
                small
                variant={t === tab ? undefined : 'ghost'}
                color={t === tab ? GOLD : C.sec}
                onClick={() => {
                  setTab(t)
                  setQ('')
                  setAdding(false)
                }}
              >
                {t}
              </Btn>
            ))}
          </div>
        </div>
      )}
      {msg && <div style={{ fontFamily: exo, fontSize: 13, color: C.red }}>{msg}</div>}

      {tab === 'OVERVIEW' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 12 }}>
          {cos
            .filter(c => !co || c.id === co)
            .map(c => (
              <div key={c.id} style={{ ...card, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div>
                  <div style={{ fontFamily: exo, fontSize: 17, fontWeight: 700, color: C.text }}>{c.name}</div>
                  <div style={{ fontFamily: exo, fontSize: 12, color: C.sec, marginTop: 2 }}>
                    <span>Logistics Manager</span>: {c.managers || '—'}
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                  {(
                    [
                      ['PARTNERS', c.partners],
                      ['ITEMS', c.items],
                      ['PURCHASE ORDERS', c.purchase_orders],
                      ['SALES ORDERS', c.sales_orders],
                      ['OPEN SHIPMENTS', c.shipments_open],
                      ['IN TRANSIT', c.in_transit],
                    ] as [string, number][]
                  ).map(([k, v]) => (
                    <div key={k} style={{ background: C.bg, borderRadius: 8, padding: '8px 10px' }}>
                      <div style={{ fontFamily: mono, fontSize: 18, fontWeight: 700, color: C.text }}>
                        {Number(v || 0).toLocaleString()}
                      </div>
                      <div style={{ ...lab, fontSize: 10 }}>{k}</div>
                    </div>
                  ))}
                </div>
                {c.i_am_lm && <div style={{ ...lab, color: GOLD }}>YOU ARE ITS LOGISTICS MANAGER</div>}
                <Link href="/lm-ld" style={{ ...lab, color: GOLD, textDecoration: 'none' }}>
                  LD/LM MANAGEMENT →
                </Link>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <Btn small color={GOLD} disabled={busy} onClick={() => actAsManager(c.id)}>
                    ACT AS ITS LOGISTICS MANAGER
                  </Btn>
                  <Link href="/my-map" style={{ ...lab, color: C.sec, alignSelf: 'center', textDecoration: 'none' }}>
                    MY MAP →
                  </Link>
                </div>
              </div>
            ))}
        </div>
      )}

      {tab !== 'OVERVIEW' && cos.length > 0 && (
        <div style={card}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 10, flexWrap: 'wrap' }}>
            <div style={{ minWidth: 280 }}>
              <Input value={q} placeholder="Search" onChange={e => setQ(e.target.value)} />
            </div>
            <span style={{ ...lab }}>{busy ? 'LOADING…' : total === null ? '' : `${total.toLocaleString()} ROWS`}</span>
            {total !== null && total > rows.length && (
              <span
                style={{ fontFamily: exo, fontSize: 12, color: C.faint }}
              >{`Showing the first ${rows.length}. Search to narrow the list.`}</span>
            )}
            {tab !== 'SHIPMENTS' && (
              <div style={{ marginInlineStart: 'auto' }}>
                <Btn small color={GOLD} disabled={busy} onClick={() => setAdding(a => !a)}>
                  {adding ? 'CLOSE' : '+ NEW'}
                </Btn>
              </div>
            )}
          </div>
          {adding && (tab === 'PARTNERS' || tab === 'ITEMS' || tab === 'LOCATIONS') && (
            <NewShared kind={tab} cos={cos} start={co} onDone={() => load()} />
          )}
          {adding && (tab === 'PURCHASE ORDERS' || tab === 'SALES ORDERS') && (
            <NewOrder
              cos={cos}
              start={co}
              sales={tab === 'SALES ORDERS'}
              busy={busy}
              go={(id, to) => actAsManager(id, to)}
            />
          )}
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              {tab === 'PARTNERS' && (
                <>
                  <thead>
                    <tr>
                      <th style={th}>ORGANIZATION</th>
                      <th style={th}>CODE</th>
                      <th style={th}>PARTNER</th>
                      <th style={th}>TYPE</th>
                      <th style={th}>COUNTRY</th>
                      <th style={th}>STATUS</th>
                      <th style={th}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={(r.tenant_id || '') + (r.key || i)}>
                        {coCell(r.tenant_id)}
                        <td style={{ ...td, fontFamily: mono }}>{r.key}</td>
                        <td style={td}>{r.name}</td>
                        <td style={td}>{r.type}</td>
                        <td style={td}>{r.country}</td>
                        <td style={td}>{r.active ? 'ACTIVE' : 'INACTIVE'}</td>
                        <td style={td}>{work(r.tenant_id, '/stakeholders')}</td>
                      </tr>
                    ))}
                  </tbody>
                </>
              )}
              {tab === 'ITEMS' && (
                <>
                  <thead>
                    <tr>
                      <th style={th}>ORGANIZATION</th>
                      <th style={th}>ITEM CODE</th>
                      <th style={th}>DESCRIPTION</th>
                      <th style={th}>TYPE</th>
                      <th style={th}>UOM</th>
                      <th style={th}>HS CODE</th>
                      <th style={th}>STATUS</th>
                      <th style={th}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={(r.tenant_id || '') + (r.item_code || i)}>
                        {coCell(r.tenant_id)}
                        <td style={{ ...td, fontFamily: mono }}>{r.item_code}</td>
                        <td style={td}>{r.description}</td>
                        <td style={td}>{r.type_name || r.type_code}</td>
                        <td style={td}>{r.base_uom}</td>
                        <td style={{ ...td, fontFamily: mono }}>{r.hs_code}</td>
                        <td style={td}>{r.status}</td>
                        <td style={td}>{work(r.tenant_id, '/admin/items')}</td>
                      </tr>
                    ))}
                  </tbody>
                </>
              )}
              {tab === 'LOCATIONS' && (
                <>
                  <thead>
                    <tr>
                      <th style={th}>ORGANIZATION</th>
                      <th style={th}>CODE</th>
                      <th style={th}>NAME</th>
                      <th style={th}>COUNTRY</th>
                      <th style={th}>CITY</th>
                      <th style={th}>ADDRESS</th>
                      <th style={th}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={(r.tenant_id || '') + (r.code || i)}>
                        {coCell(r.tenant_id)}
                        <td style={{ ...td, fontFamily: mono }}>{r.code}</td>
                        <td style={td}>{r.data?.LOC_NAME}</td>
                        <td style={td}>{r.data?.CNT_CODE}</td>
                        <td style={td}>{r.data?.CITY}</td>
                        <td style={td}>{r.data?.ADDRESS}</td>
                        <td style={td}>{work(r.tenant_id, '/admin/locations')}</td>
                      </tr>
                    ))}
                  </tbody>
                </>
              )}
              {(tab === 'PURCHASE ORDERS' || tab === 'SALES ORDERS') && (
                <>
                  <thead>
                    <tr>
                      <th style={th}>ORGANIZATION</th>
                      <th style={th}>ORDER NO</th>
                      <th style={th}>DATE</th>
                      <th style={th}>INCOTERM</th>
                      <th style={th}>CURRENCY</th>
                      <th style={th}>STATUS</th>
                      <th style={th}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(r => (
                      <tr key={r.id}>
                        {coCell(r.tenant_id)}
                        <td style={{ ...td, fontFamily: mono }}>{r.order_no}</td>
                        <td style={td}>{r.order_date || ''}</td>
                        <td style={td}>{r.incoterm}</td>
                        <td style={td}>{r.currency}</td>
                        <td style={td}>{r.status}</td>
                        <td style={td}>
                          {work(r.tenant_id, tab === 'PURCHASE ORDERS' ? '/orders/purchase' : '/orders/sales')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </>
              )}
              {tab === 'SHIPMENTS' && (
                <>
                  <thead>
                    <tr>
                      <th style={th}>ORGANIZATION</th>
                      <th style={th}>REFERENCE</th>
                      <th style={th}>DESCRIPTION</th>
                      <th style={th}>FROM</th>
                      <th style={th}>TO</th>
                      <th style={th}>STATUS</th>
                      <th style={th}>DUE</th>
                      <th style={th}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(r => (
                      <tr key={r.id}>
                        {coCell(r.tenant_id)}
                        <td style={{ ...td, fontFamily: mono }}>{r.reference}</td>
                        <td style={td}>{r.description}</td>
                        <td style={td}>{r.port_of_loading}</td>
                        <td style={td}>{r.port_of_discharge}</td>
                        <td style={td}>{r.status}</td>
                        <td style={td}>{r.due_at ? String(r.due_at).slice(0, 10) : ''}</td>
                        <td style={td}>{work(r.tenant_id, `/shipments/${r.id}`)}</td>
                      </tr>
                    ))}
                  </tbody>
                </>
              )}
            </table>
            {!busy && rows.length === 0 && (
              <div style={{ fontFamily: exo, fontSize: 13, color: C.faint, padding: 12 }}>Nothing found.</div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/* ---------------- New record for several companies ---------------- */
const KINDS = ['RAW', 'SEMI', 'FINISHED', 'PACKAGING', 'CONSUMABLE', 'SERVICE', 'TRADED', 'UNSORTED']
const PTYPES: [string, string][] = [
  ['VND', 'VENDOR'],
  ['LSP', 'LSP / FORWARDER'],
  ['CUS', 'CUSTOMER'],
  ['BRK', 'CUSTOMS BROKER'],
  ['CRR', 'CARRIER'],
  ['INS', 'INSURER'],
  ['WHS', 'WAREHOUSE'],
  ['OTH', 'OTHER'],
]
const fieldS: CSSProperties = {
  background: C.bg,
  color: C.text,
  border: `1px solid ${C.border}`,
  borderRadius: 6,
  padding: '7px 10px',
  fontFamily: exo,
  fontSize: 13,
  width: '100%',
  boxSizing: 'border-box',
}
function F({ label, children }: { label: string; children: any }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={lab}>{label}</span>
      {children}
    </label>
  )
}
function NewShared({
  kind,
  cos,
  start,
  onDone,
}: {
  kind: 'PARTNERS' | 'ITEMS' | 'LOCATIONS'
  cos: Co[]
  start: string
  onDone: () => void
}) {
  const [supabase] = useState(() => createClient())
  const [pick, setPick] = useState<string[]>(start ? [start] : cos.map(c => c.id))
  const [v, setV] = useState<Record<string, string>>({
    base_uom: 'PCS',
    type_code: 'UNSORTED',
    country: 'EG',
    CNT_CODE: 'EG',
  })
  const [roles, setRoles] = useState<string[]>(['VND'])
  const [noTax, setNoTax] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [res, setRes] = useState<{ company: string; ok: boolean; error?: string; code?: string }[] | null>(null)
  const name = Object.fromEntries(cos.map(c => [c.id, c.name]))
  const set = (k: string) => (e: any) => setV(x => ({ ...x, [k]: e.target.value }))
  const tog = (l: string[], x: string) => (l.includes(x) ? l.filter(y => y !== x) : [...l, x])
  async function save() {
    setBusy(true)
    setErr('')
    setRes(null)
    let r: any
    if (kind === 'ITEMS')
      r = await directorItemAdd(supabase, {
        p_companies: pick,
        p_item: {
          item_code: v.item_code,
          description: v.description,
          description_ar: v.description_ar,
          type_code: v.type_code,
          base_uom: v.base_uom,
          hs_code: v.hs_code,
          barcode: v.barcode,
        },
      })
    else if (kind === 'PARTNERS')
      r = await directorPartnerAdd(supabase, {
        p_companies: pick,
        p: { name: v.name, country: v.country, tax: noTax ? '' : v.tax, alias: v.alias, roles },
      })
    else
      r = await directorLocationAdd(supabase, {
        p_companies: pick,
        p: { LOC_CODE: v.LOC_CODE, LOC_NAME: v.LOC_NAME, CNT_CODE: v.CNT_CODE, CITY: v.CITY, ADDRESS: v.ADDRESS },
      })
    setBusy(false)
    if (r.error) {
      setErr(errMsg(r.error))
      return
    }
    setRes(r.data || [])
    onDone()
  }
  const title = kind === 'ITEMS' ? 'NEW ITEM' : kind === 'PARTNERS' ? 'NEW PARTNER' : 'NEW LOCATION'
  const ready =
    pick.length > 0 &&
    (kind === 'ITEMS'
      ? !!(v.item_code && v.description)
      : kind === 'PARTNERS'
        ? !!(v.name && roles.length && v.country?.length === 2 && taxAnswered({ tax: v.tax || '', none: noTax }))
        : !!(v.LOC_CODE && v.LOC_NAME))
  return (
    <div
      style={{
        background: C.bg,
        border: `1px solid ${GOLD}55`,
        borderRadius: 8,
        padding: 14,
        marginBottom: 12,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}
    >
      <div style={{ ...lab, color: GOLD }}>{title}</div>
      <div>
        <div style={lab}>USED BY THESE ORGANIZATIONS</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
          {cos.map(c => (
            <label
              key={c.id}
              style={{
                display: 'flex',
                gap: 6,
                alignItems: 'center',
                border: `1px solid ${pick.includes(c.id) ? GOLD : C.border}`,
                borderRadius: 6,
                padding: '5px 10px',
                cursor: 'pointer',
                fontFamily: exo,
                fontSize: 13,
                color: C.text,
              }}
            >
              <input type="checkbox" checked={pick.includes(c.id)} onChange={() => setPick(p => tog(p, c.id))} />
              {c.name}
            </label>
          ))}
        </div>
        <div style={{ fontFamily: exo, fontSize: 12, color: C.faint, marginTop: 6 }}>
          {kind === 'PARTNERS'
            ? 'One partner, linked to each ticked organization with its own partner code.'
            : 'Each ticked organization gets its own copy, which it can change later.'}
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10 }}>
        {kind === 'ITEMS' && (
          <>
            <F label="ITEM CODE">
              <input style={fieldS} value={v.item_code || ''} onChange={set('item_code')} />
            </F>
            <F label="DESCRIPTION">
              <input style={fieldS} value={v.description || ''} onChange={set('description')} />
            </F>
            <F label="ARABIC DESCRIPTION">
              <input style={fieldS} dir="rtl" value={v.description_ar || ''} onChange={set('description_ar')} />
            </F>
            <F label="TYPE">
              <select style={fieldS} value={v.type_code} onChange={set('type_code')}>
                {KINDS.map(k => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </F>
            <F label="UNIT">
              <input style={fieldS} value={v.base_uom || ''} onChange={set('base_uom')} />
            </F>
            <F label="HS CODE">
              <input style={fieldS} value={v.hs_code || ''} onChange={set('hs_code')} />
            </F>
            <F label="BARCODE">
              <input style={fieldS} value={v.barcode || ''} onChange={set('barcode')} />
            </F>
          </>
        )}
        {kind === 'PARTNERS' && (
          <>
            <F label="NAME">
              <input style={fieldS} value={v.name || ''} onChange={set('name')} />
            </F>
            <F label="COUNTRY">
              <input
                style={fieldS}
                maxLength={2}
                value={v.country || ''}
                onChange={e => setV(x => ({ ...x, country: e.target.value.toUpperCase() }))}
              />
            </F>
            <F label="TAX NUMBER">
              <input style={fieldS} disabled={noTax} value={v.tax || ''} onChange={set('tax')} />
            </F>
            <F label="SHORT NAME">
              <input style={fieldS} value={v.alias || ''} onChange={set('alias')} />
            </F>
          </>
        )}
        {kind === 'LOCATIONS' && (
          <>
            <F label="LOCATION CODE">
              <input
                style={fieldS}
                value={v.LOC_CODE || ''}
                onChange={e => setV(x => ({ ...x, LOC_CODE: e.target.value.toUpperCase() }))}
              />
            </F>
            <F label="NAME">
              <input style={fieldS} value={v.LOC_NAME || ''} onChange={set('LOC_NAME')} />
            </F>
            <F label="COUNTRY">
              <input
                style={fieldS}
                maxLength={2}
                value={v.CNT_CODE || ''}
                onChange={e => setV(x => ({ ...x, CNT_CODE: e.target.value.toUpperCase() }))}
              />
            </F>
            <F label="CITY">
              <input style={fieldS} value={v.CITY || ''} onChange={set('CITY')} />
            </F>
            <F label="ADDRESS">
              <input style={fieldS} value={v.ADDRESS || ''} onChange={set('ADDRESS')} />
            </F>
          </>
        )}
      </div>
      {kind === 'PARTNERS' && (
        <NoTaxId
          none={noTax}
          onChange={none => {
            setNoTax(none)
            if (none) setV(x => ({ ...x, tax: '' }))
          }}
        />
      )}
      {kind === 'PARTNERS' && (
        <div>
          <div style={lab}>PARTNER TYPE</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
            {PTYPES.map(([k, l]) => (
              <label
                key={k}
                style={{
                  display: 'flex',
                  gap: 6,
                  alignItems: 'center',
                  fontFamily: exo,
                  fontSize: 13,
                  color: C.text,
                  cursor: 'pointer',
                }}
              >
                <input type="checkbox" checked={roles.includes(k)} onChange={() => setRoles(r => tog(r, k))} />
                {l}
              </label>
            ))}
          </div>
        </div>
      )}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <Btn small color={GOLD} disabled={busy || !ready} onClick={save}>
          {busy ? 'SAVING…' : 'SAVE'}
        </Btn>
        {pick.length === 0 && (
          <span style={{ fontFamily: exo, fontSize: 12, color: C.sec }}>Tick at least one organization.</span>
        )}
        {err && <span style={{ fontFamily: exo, fontSize: 13, color: C.red }}>{err}</span>}
      </div>
      {res && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {res.map(x => (
            <div key={x.company} style={{ fontFamily: exo, fontSize: 13, color: x.ok ? '#22C55E' : C.red }}>
              {x.ok ? '✓' : '✕'} {name[x.company] || x.company}
              {x.code ? ` · ${x.code}` : ''}
              {x.error ? `: ${x.error}` : ''}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
function NewOrder({
  cos,
  start,
  sales,
  busy,
  go,
}: {
  cos: Co[]
  start: string
  sales: boolean
  busy: boolean
  go: (id: string, to: string) => void
}) {
  const [pick, setPick] = useState(start || '')
  return (
    <div
      style={{
        background: C.bg,
        border: `1px solid ${GOLD}55`,
        borderRadius: 8,
        padding: 14,
        marginBottom: 12,
        display: 'flex',
        gap: 10,
        alignItems: 'center',
        flexWrap: 'wrap',
      }}
    >
      <span style={{ ...lab, color: GOLD }}>{sales ? 'NEW SALES ORDER' : 'NEW PURCHASE ORDER'}</span>
      <select aria-label="Choose an organization" value={pick} onChange={e => setPick(e.target.value)} style={selS}>
        <option value="">Choose an organization</option>
        {cos.map(c => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <Btn
        small
        color={GOLD}
        disabled={busy || !pick}
        onClick={() => go(pick, sales ? '/orders/sales' : '/orders/purchase')}
      >
        OPEN ITS ORDERS
      </Btn>
      <span style={{ fontFamily: exo, fontSize: 12, color: C.sec }}>
        An order belongs to one organization only. You work on it as that organization's Logistics Manager.
      </span>
    </div>
  )
}

/* ---------------- Platform admins: Directors and their companies ---------------- */
export function DirectorsAdmin({ embedded, onChange }: { embedded?: boolean; onChange?: () => void } = {}) {
  const [supabase] = useState(() => createClient())
  const [dirs, setDirs] = useState<Dir[] | null>(null)
  const [clients, setClients] = useState<{ id: string; name: string }[]>([])
  const [sel, setSel] = useState<Record<string, string[]>>({})
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  const load = useCallback(() => {
    directorList(supabase, { p_user: null }).then(({ data, error }: any) => {
      if (error) setMsg(errMsg(error))
      const l = (data || []) as Dir[]
      setDirs(l)
      setSel(Object.fromEntries(l.map(d => [d.user_id, d.companies.map(c => c.id)])))
      onChange?.()
    })
  }, [supabase, onChange])
  useEffect(() => {
    load()
    companyRows(supabase)
      .select('id, name')
      .eq('account_type', 'client')
      .order('name')
      .then(({ data }: any) => setClients(data || []))
  }, [supabase, load])
  const [addCo, setAddCo] = useState('')
  const [addPeople, setAddPeople] = useState<Person[]>([])
  const [addUser, setAddUser] = useState('')
  useEffect(() => {
    setAddUser('')
    setAddPeople([])
    if (!addCo) return
    directorPeople(supabase, { p_company: addCo }).then(({ data, error }: any) => {
      if (error) setMsg(errMsg(error))
      setAddPeople(((data || []) as Person[]).filter(p => p.is_active && p.portal_role !== 'logistics_director'))
    })
  }, [supabase, addCo])
  async function make(u: string, on: boolean) {
    setBusy(u)
    setMsg('')
    const { error } = await directorMake(supabase, { p_user: u, p_on: on })
    setBusy('')
    if (error) setMsg(errMsg(error))
    else {
      setAddCo('')
      load()
    }
  }
  async function seat(d: Dir, c: string) {
    setBusy(d.user_id)
    setMsg('')
    const { error } = await directorTakeLm(supabase, { p_company: c, p_director: d.user_id })
    setBusy('')
    if (error) setMsg(errMsg(error))
    else load()
  }
  const toggle = (u: string, c: string) =>
    setSel(s => ({ ...s, [u]: (s[u] || []).includes(c) ? (s[u] || []).filter(x => x !== c) : [...(s[u] || []), c] }))
  async function save(d: Dir) {
    setBusy(d.user_id)
    setMsg('')
    const { error } = await directorSetCompanies(supabase, {
      p_user: d.user_id,
      p_companies: sel[d.user_id] || [],
    })
    setBusy('')
    if (error) setMsg(errMsg(error))
    else load()
  }
  return (
    <div style={{ padding: embedded ? 0 : 24, display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 1200 }}>
      <div>
        <div style={{ ...lab, color: GOLD }}>{embedded ? 'LOGISTICS DIRECTORS' : 'PLATFORM'}</div>
        {!embedded && (
          <div style={{ fontFamily: exo, fontSize: 22, fontWeight: 700, color: C.text, marginTop: 4 }}>
            Logistics Directors
          </div>
        )}
        <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 6, lineHeight: 1.6 }}>
          <span>
            A Logistics Director sees and works on all the organizations chosen here, and can act as the Logistics
            Manager of any of them.
          </span>{' '}
          <span>
            Pick a Portal Client organization and a person below to make them a Logistics Director, then tick the
            organizations they direct and press SAVE ORGANIZATIONS.
          </span>{' '}
          <span>You can also do it in Users &amp; Logins with MAKE LD.</span>
        </div>
      </div>
      <div style={{ ...card, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ ...lab, color: GOLD }}>ADD A LOGISTICS DIRECTOR</span>
        <select aria-label="Choose an organization" value={addCo} onChange={e => setAddCo(e.target.value)} style={selS}>
          <option value="">Choose an organization</option>
          {clients.map(c => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Choose a person"
          value={addUser}
          disabled={!addCo}
          onChange={e => setAddUser(e.target.value)}
          style={selS}
        >
          <option value="">Choose a person</option>
          {addPeople.map(p => (
            <option key={p.id} value={p.id}>
              {p.full_name}
              {p.portal_role === 'logistics_manager' ? ' (LM)' : ''}
            </option>
          ))}
        </select>
        <Btn small color={GOLD} disabled={!addUser || !!busy} onClick={() => make(addUser, true)}>
          MAKE LOGISTICS DIRECTOR
        </Btn>
      </div>
      {msg && <div style={{ fontFamily: exo, fontSize: 13, color: C.red }}>{msg}</div>}
      {dirs && dirs.length === 0 && (
        <div style={card}>
          <span style={{ fontFamily: exo, color: C.sec }}>No Logistics Directors yet.</span>
        </div>
      )}
      {(dirs || []).map(d => (
        <div key={d.user_id} style={{ ...card, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'baseline',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <div>
              <span style={{ fontFamily: exo, fontSize: 16, fontWeight: 700, color: C.text }}>{d.full_name}</span>
              {d.username && <span style={{ fontFamily: mono, fontSize: 12, color: C.sec }}> · {d.username}</span>}
              <div style={{ fontFamily: exo, fontSize: 12, color: C.sec }}>
                <span>Home organization</span>: {d.home}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <Btn small color={GOLD} disabled={!!busy} onClick={() => save(d)}>
                {busy === d.user_id ? 'SAVING…' : 'SAVE ORGANIZATIONS'}
              </Btn>
              <Btn small variant="ghost" color={C.red} disabled={!!busy} onClick={() => make(d.user_id, false)}>
                STOP AS DIRECTOR
              </Btn>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {clients.map(c => {
              const on = (sel[d.user_id] || []).includes(c.id) || c.id === d.home_id
              return (
                <label
                  key={c.id}
                  style={{
                    display: 'flex',
                    gap: 6,
                    alignItems: 'center',
                    border: `1px solid ${on ? GOLD : C.border}`,
                    borderRadius: 6,
                    padding: '5px 10px',
                    cursor: c.id === d.home_id ? 'default' : 'pointer',
                    fontFamily: exo,
                    fontSize: 13,
                    color: C.text,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={c.id === d.home_id}
                    onChange={() => toggle(d.user_id, c.id)}
                  />
                  {c.name}
                  {d.companies.some(x => x.id === c.id && x.is_lm) && (
                    <span style={{ ...lab, fontSize: 10, color: GOLD }}>LM</span>
                  )}
                  {d.companies.some(x => x.id === c.id && !x.is_lm) && (
                    <button
                      type="button"
                      disabled={!!busy}
                      onClick={e => {
                        e.preventDefault()
                        seat(d, c.id)
                      }}
                      title="Make this Director the organization's Logistics Manager"
                      style={{
                        ...lab,
                        fontSize: 10,
                        color: GOLD,
                        background: 'none',
                        border: `1px solid ${GOLD}55`,
                        borderRadius: 4,
                        padding: '1px 5px',
                        cursor: 'pointer',
                      }}
                    >
                      SET AS ITS LM
                    </button>
                  )}
                </label>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}
