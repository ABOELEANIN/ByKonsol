'use client'
// Order line item picker: links a PO/SO line to the company's item master, and creates a missing item in place.
// rpc fn_order_item_search / fn_order_item_create / fn_item_meta. Added 2026-12-15 (thread "Link PO and SO lines to items").
import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { Btn, C, exo, mono } from '@/shared/ui/kit'
import { createItem, itemMeta, searchItems } from '../data/items'

type Hit = {
  item_code: string
  description: string
  description_ar: string | null
  base_uom: string
  hs_code: string | null
  type_code: string
  status: string
  exact: boolean
}
type LinePatch = {
  item_code?: string
  description_ar?: string
  description_en?: string
  uom?: string
  hs_code?: string
}

const norm = (s: string) => (s || '').replace(/\*/g, 'X').trim().replace(/ /g, '-').toUpperCase()
const AR = /[؀-ۿ]/
// item master unit -> order unit (fn_master_uoms codes)
const TO_ORDER: Record<string, string> = {
  KG: 'KGM',
  G: 'GRM',
  L: 'LTR',
  M: 'MTR',
  M2: 'MTK',
  M3: 'CBM',
  CM: 'CMT',
  H: 'HUR',
}

// codes the editor saw as missing from the item master (read by the order editor before saving)
const missing = new Set<string>()
export const isMissingItem = (code: string) => missing.has(norm(code))

function fromItem(h: Hit, uoms: { code: string }[]): LinePatch {
  const u = TO_ORDER[h.base_uom] || h.base_uom
  const p: LinePatch = { item_code: h.item_code }
  if (AR.test(h.description || '')) p.description_ar = h.description
  else {
    p.description_en = h.description
    if (h.description_ar) p.description_ar = h.description_ar
  }
  if (uoms.some(x => x.code === u)) p.uom = u
  if (h.hs_code) p.hs_code = h.hs_code
  return p
}

export default function ItemCell({
  kind,
  company,
  line,
  uoms,
  onPatch,
  style,
}: {
  kind: 'PO' | 'SO'
  company: string
  uoms: { code: string; name?: string }[]
  line: { item_code: string; description_ar: string; description_en: string; uom: string; hs_code: string }
  onPatch: (p: LinePatch) => void
  style: React.CSSProperties
}) {
  const supabase = useRef(createClient()).current
  const inRef = useRef<HTMLInputElement>(null)
  const [hits, setHits] = useState<Hit[]>([])
  const [open, setOpen] = useState(false)
  const [state, setState] = useState<'' | 'linked' | 'missing' | 'checking'>('')
  const [box, setBox] = useState<{ left: number; top: number; width: number } | null>(null)
  const [adding, setAdding] = useState<null | {
    item_code: string
    description: string
    description_ar: string
    type_code: string
    uom: string
    hs_code: string
  }>(null)
  const [types, setTypes] = useState<{ code: string; name: string }[]>([])
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const code = line.item_code || ''

  // search + exact check, 250 ms after typing stops
  useEffect(() => {
    const q = code.trim()
    if (!company || !q) {
      setHits([])
      setState('')
      missing.delete(norm(q))
      return
    }
    setState(s => (s === 'linked' ? s : 'checking'))
    let live = true
    const t = setTimeout(async () => {
      const { data } = await searchItems(supabase, { p_tenant: company, p_q: q, p_limit: 8 })
      if (!live) return
      const list = (data || []) as Hit[]
      setHits(list)
      const ok = list.some(h => h.item_code === norm(q))
      setState(ok ? 'linked' : 'missing')
      if (ok) missing.delete(norm(q))
      else missing.add(norm(q))
    }, 250)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [code, company, supabase])

  useEffect(
    () => () => {
      missing.delete(norm(code))
    },
    [code],
  )

  const place = () => {
    const r = inRef.current?.getBoundingClientRect()
    if (r) setBox({ left: r.left, top: r.bottom + 2, width: Math.max(r.width, 360) })
  }
  const pick = (h: Hit) => {
    onPatch(fromItem(h, uoms))
    setOpen(false)
    setState('linked')
    missing.delete(norm(h.item_code))
  }

  async function startAdd() {
    setErr('')
    setAdding({
      item_code: norm(code),
      description: line.description_en || line.description_ar || '',
      description_ar: line.description_ar || '',
      type_code: kind === 'SO' ? 'FINISHED' : 'UNSORTED',
      uom: line.uom || 'PCS',
      hs_code: line.hs_code || '',
    })
    if (!types.length) {
      const { data } = await itemMeta(supabase, company)
      const t = (data?.types || []) as { code: string; name: string }[]
      setTypes(t)
    }
  }
  async function create() {
    if (!adding) return
    if (!adding.item_code.trim() || !(adding.description.trim() || adding.description_ar.trim())) {
      setErr('Goods/service code and a description are required')
      return
    }
    setBusy(true)
    setErr('')
    const { data, error } = await createItem(supabase, {
      p_kind: kind,
      p_tenant: company,
      p_item: adding,
    })
    setBusy(false)
    if (error) {
      setErr(error.message)
      return
    }
    const it = data
    pick({
      item_code: it.item_code,
      description: it.description,
      description_ar: it.description_ar,
      base_uom: it.base_uom,
      hs_code: it.hs_code,
      type_code: it.type_code,
      status: it.status,
      exact: true,
    })
    setAdding(null)
  }

  const small: React.CSSProperties = {
    fontFamily: mono,
    fontSize: 10,
    letterSpacing: '0.03em',
    marginTop: 3,
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    whiteSpace: 'nowrap',
  }
  const fld: React.CSSProperties = { ...style, width: '100%' }
  const lab: React.CSSProperties = {
    fontFamily: mono,
    fontSize: 11,
    color: C.faint,
    letterSpacing: '0.03em',
    marginBottom: 4,
  }

  return (
    <div style={{ minWidth: 170 }}>
      <input
        ref={inRef}
        aria-label="Goods/service code"
        value={code}
        autoComplete="off"
        placeholder="Search goods & services…"
        onChange={e => {
          onPatch({ item_code: e.target.value })
          place()
          setOpen(true)
        }}
        onFocus={() => {
          place()
          setOpen(true)
        }}
        onBlur={() => setTimeout(() => setOpen(false), 180)}
        style={style}
      />
      {code.trim() && company && (
        <div style={small}>
          {state === 'linked' && <span style={{ color: C.green }}>✓ IN GOODS &amp; SERVICES</span>}
          {state === 'checking' && <span style={{ color: C.faint }}>…</span>}
          {state === 'missing' && (
            <>
              <span style={{ color: C.amber }}>NOT IN GOODS &amp; SERVICES</span>
              <button
                type="button"
                onClick={startAdd}
                style={{
                  background: 'transparent',
                  border: `1px solid ${C.blue}66`,
                  color: C.blue,
                  borderRadius: 3,
                  padding: '1px 6px',
                  fontFamily: mono,
                  fontSize: 10,
                  cursor: 'pointer',
                }}
              >
                + NEW GOODS/SERVICE
              </button>
            </>
          )}
        </div>
      )}
      {open && box && hits.length > 0 && (
        <div
          role="listbox"
          style={{
            position: 'fixed',
            left: box.left,
            top: box.top,
            width: box.width,
            maxHeight: 280,
            overflowY: 'auto',
            zIndex: 1200,
            background: 'var(--byk-bg)',
            border: '1px solid var(--byk-border)',
            borderRadius: 8,
            boxShadow: '0 8px 24px rgba(0,0,0,0.25)',
          }}
        >
          {hits.map(h => (
            <div
              key={h.item_code}
              role="option"
              aria-selected={h.exact}
              onMouseDown={e => {
                e.preventDefault()
                pick(h)
              }}
              style={{
                padding: '7px 10px',
                cursor: 'pointer',
                borderBottom: '1px solid var(--byk-border)',
                fontFamily: exo,
                fontSize: 13,
                color: C.text,
              }}
            >
              <span style={{ fontFamily: mono, fontSize: 12, color: C.blue }}>{h.item_code}</span>
              <span style={{ color: C.faint, fontFamily: mono, fontSize: 11 }}>
                {' '}
                · {h.base_uom}
                {h.status !== 'ACTIVE' ? ` · ${h.status}` : ''}
              </span>
              <div
                dir="auto"
                style={{
                  color: C.sec,
                  fontSize: 12,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {h.description}
              </div>
            </div>
          ))}
        </div>
      )}
      {adding && (
        <div
          onMouseDown={e => {
            if (e.target === e.currentTarget) setAdding(null)
          }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1300,
            background: 'rgba(0,0,0,0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            role="dialog"
            aria-label="New goods/service"
            style={{
              background: 'var(--byk-bg)',
              border: '1px solid var(--byk-border)',
              borderRadius: 10,
              padding: 18,
              width: 'min(560px, 100%)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>
              GOODS &amp; SERVICES MASTER
            </div>
            <div style={{ fontFamily: exo, fontSize: 18, color: C.text }}>New goods/service</div>
            <div style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>
              It is added to your organization&apos;s goods &amp; services and this line is linked to it.
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
              <div>
                <div style={lab}>GOODS/SERVICE CODE *</div>
                <input
                  aria-label="Goods/service code"
                  value={adding.item_code}
                  onChange={e => setAdding({ ...adding, item_code: e.target.value.toUpperCase() })}
                  style={fld}
                />
              </div>
              <div>
                <div style={lab}>GOODS/SERVICE TYPE</div>
                <select
                  aria-label="Goods/service type"
                  value={adding.type_code}
                  onChange={e => setAdding({ ...adding, type_code: e.target.value })}
                  style={fld}
                >
                  {(types.length ? types : [{ code: adding.type_code, name: adding.type_code }]).map(t => (
                    <option key={t.code} value={t.code}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <div style={lab}>DESCRIPTION (ENGLISH) *</div>
                <input
                  aria-label="Description English"
                  value={adding.description}
                  onChange={e => setAdding({ ...adding, description: e.target.value })}
                  style={fld}
                />
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <div style={lab}>DESCRIPTION (ARABIC)</div>
                <input
                  aria-label="Description Arabic"
                  dir="rtl"
                  lang="ar"
                  value={adding.description_ar}
                  onChange={e => setAdding({ ...adding, description_ar: e.target.value })}
                  style={fld}
                />
              </div>
              <div>
                <div style={lab}>UOM</div>
                <select
                  aria-label="UOM"
                  value={adding.uom}
                  onChange={e => setAdding({ ...adding, uom: e.target.value })}
                  style={fld}
                >
                  {uoms.map(u => (
                    <option key={u.code} value={u.code}>
                      {u.code}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div style={lab}>HS CODE</div>
                <input
                  aria-label="HS code"
                  value={adding.hs_code}
                  onChange={e => setAdding({ ...adding, hs_code: e.target.value })}
                  style={fld}
                />
              </div>
            </div>
            {err && <div style={{ color: C.red, fontFamily: exo, fontSize: 13 }}>{err}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <Btn variant="ghost" color={C.muted} onClick={() => setAdding(null)}>
                CANCEL
              </Btn>
              <Btn disabled={busy} onClick={create}>
                {busy ? 'SAVING…' : 'CREATE GOODS/SERVICE'}
              </Btn>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
