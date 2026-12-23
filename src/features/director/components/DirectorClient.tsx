'use client'

import { useState, useMemo, useCallback, useEffect } from 'react'
import { createClient } from '@/infra/supabase/client'
import { useRouter } from 'next/navigation'
import { directorOverview, partnerListV2, itemsPage, directorLocations, actAsManagerStart } from '../data/director'
import { errMsg, Btn, exo, C, mono, Input } from '@/shared/ui/kit'
import { recordOf, rowsOf } from '@/shared/lib/answers'
import { companiesOrders, companiesShipments } from '../data/reads'
import Link from 'next/link'
import { DirectorsAdmin } from './DirectorsAdmin'
import { GOLD, td, lab, card, TABS, th } from './directorShared'
import type { Co, Tab } from './directorShared'
import { NewShared, NewOrder } from './DirectorForms'
export { DirectorsAdmin } from './DirectorsAdmin'

/** A row of the director's partner, item, order or shipment lists (flat values only). */
type DirCell = string | number | boolean | null | undefined
type DirRow = { tenant_id: string; id?: string; [key: string]: DirCell }
/** Location columns of a md row (its data column). */
const locData = (r: DirRow) => recordOf<Record<string, DirCell>>((r as Record<string, unknown>).data)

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
  const [rows, setRows] = useState<DirRow[]>([])
  const [total, setTotal] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const name = useMemo(() => Object.fromEntries((cos || []).map(c => [c.id, c.name])), [cos])

  const loadCos = useCallback(() => {
    directorOverview(supabase).then(({ data, error }) => {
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
      if (tab === 'EXTERNAL ORGANIZATIONS') {
        const { data, error } = await partnerListV2(supabase, { p_company: co || null })
        if (error) throw error
        const s = q.trim().toLowerCase()
        const l = rowsOf<DirRow>(data).filter(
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
      } else if (tab === 'GOODS & SERVICES') {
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
        setRows(((data as { rows?: unknown } | null)?.rows || []) as DirRow[])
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
        setRows(rowsOf<DirRow>(data))
      } else if (tab === 'SHIPMENTS') {
        let r = companiesShipments(supabase, ids)
        if (q.trim()) r = r.or(`reference.ilike.%${q.trim()}%,description.ilike.%${q.trim()}%`)
        const { data, error, count } = await r.order('created_at', { ascending: false }).limit(300)
        if (error) throw error
        setTotal(count ?? null)
        setRows(rowsOf<DirRow>(data))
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
                      ['EXTERNAL ORGANIZATIONS', c.partners],
                      ['GOODS & SERVICES', c.items],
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
          {adding && (tab === 'EXTERNAL ORGANIZATIONS' || tab === 'GOODS & SERVICES' || tab === 'LOCATIONS') && (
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
              {tab === 'EXTERNAL ORGANIZATIONS' && (
                <>
                  <thead>
                    <tr>
                      <th style={th}>ORGANIZATION</th>
                      <th style={th}>CODE</th>
                      <th style={th}>EXTERNAL ORGANIZATION</th>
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
                        <td style={td}>{work(r.tenant_id, '/external-organizations')}</td>
                      </tr>
                    ))}
                  </tbody>
                </>
              )}
              {tab === 'GOODS & SERVICES' && (
                <>
                  <thead>
                    <tr>
                      <th style={th}>ORGANIZATION</th>
                      <th style={th}>GOODS/SERVICE CODE</th>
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
                        <td style={td}>{work(r.tenant_id, '/admin/goods&services')}</td>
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
                        <td style={td}>{locData(r)?.LOC_NAME}</td>
                        <td style={td}>{locData(r)?.CNT_CODE}</td>
                        <td style={td}>{locData(r)?.CITY}</td>
                        <td style={td}>{locData(r)?.ADDRESS}</td>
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
