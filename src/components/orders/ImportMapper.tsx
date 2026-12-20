'use client'
import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Btn, C, Drawer, Input, exo, mono } from '@/components/ui/kit'
import {
  FIELDS,
  applyMapping,
  colName,
  distinctUoms,
  looksLikeHeader,
  signatureOf,
  suggestFromHeader,
  suggestUom,
  type ApplyResult,
  type FieldKey,
  type Mapping,
} from '@/lib/orders-mapping'
import type { OrderKind } from '@/lib/orders-excel'

/** Map a report's columns to order fields once; the mapping is saved for the company and reused for the same layout. */
export default function ImportMapper({
  open,
  rows,
  fileName,
  note,
  kind,
  company,
  uomCodes,
  onClose,
  onApply,
  onAi,
  flash,
}: {
  open: boolean
  rows: string[][]
  fileName: string
  note?: string
  kind: OrderKind
  company: string
  uomCodes: string[]
  onClose: () => void
  onApply: (r: ApplyResult) => void
  onAi?: () => void
  flash: (m: string, ok?: boolean) => void
}) {
  const supabase = useMemo(() => createClient(), [])
  const [map, setMap] = useState<Mapping>({ fields: {}, uom: {}, skipNoItemCode: true, headerRow: false })
  const [profile, setProfile] = useState<{ id?: string; name: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const ncols = useMemo(() => Math.max(0, ...rows.slice(0, 50).map(r => r.length)), [rows])

  // Start from a saved mapping for this layout, else from the column titles
  useEffect(() => {
    if (!open || !rows.length) return
    const header = looksLikeHeader(rows)
    const sig = signatureOf(rows, header)
    let alive = true
    ;(async () => {
      const { data } = await supabase
        .from('order_import_profiles')
        .select('id,name,mapping')
        .eq('tenant_id', company)
        .eq('kind', kind)
        .eq('signature', sig)
        .maybeSingle()
      if (!alive) return
      if (data) {
        setMap(data.mapping as Mapping)
        setProfile({ id: data.id, name: data.name })
        return
      }
      const fields = header ? suggestFromHeader(rows[0]) : {}
      setMap({ fields, uom: {}, skipNoItemCode: true, headerRow: header })
      setProfile({
        name:
          fileName
            .replace(/\.[^.]+$/, '')
            .replace(/[_-]?\d{4,}.*$/, '')
            .replace(/_/g, ' ')
            .trim() || 'Report',
      })
    })()
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, rows, company, kind])

  // Suggest portal codes for UOM texts not mapped yet
  const uomValues = useMemo(() => distinctUoms(rows, map), [rows, map.fields.uom?.col, map.headerRow]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const missing = uomValues.filter(u => map.uom[u.value] === undefined)
    if (missing.length)
      setMap(m => ({
        ...m,
        uom: { ...m.uom, ...Object.fromEntries(missing.map(u => [u.value, suggestUom(u.value, uomCodes)])) },
      }))
  }, [uomValues]) // eslint-disable-line react-hooks/exhaustive-deps

  const body = map.headerRow ? rows.slice(1) : rows
  const sample = (col: number) => {
    const out: string[] = []
    for (const r of body) {
      const v = (r[col] || '').trim()
      if (v && !out.includes(v)) out.push(v)
      if (out.length >= 3) break
    }
    return out
  }
  const title = (i: number) => (map.headerRow ? rows[0][i] : '') || sample(i)[0] || ''
  const setField = (k: FieldKey, v: string) =>
    setMap(m => {
      const fields = { ...m.fields }
      if (v === '') delete fields[k]
      else if (v === 'fixed') fields[k] = { fixed: fields[k]?.fixed || '' }
      else fields[k] = { col: Number(v) }
      return { ...m, fields }
    })

  const missing = FIELDS.filter(f => f.required && f.key !== 'stakeholder_name' && !map.fields[f.key]).map(f => f.label)
  if (!map.fields.stakeholder_name && !map.fields.stakeholder_tax_id) missing.push('Partner name or tax ID')
  if (!map.fields.unit_price && !map.fields.total_price) missing.push('Unit price or line total')
  if (!map.fields.description && !map.fields.description_ar && !map.fields.description_en) missing.push('a description')
  const unmappedUom = uomValues.filter(u => !map.uom[u.value])

  async function save() {
    const sig = signatureOf(rows, map.headerRow)
    const name = (profile?.name || 'Report').trim()
    const { data, error } = await supabase
      .from('order_import_profiles')
      .upsert(
        { tenant_id: company, kind, name, signature: sig, mapping: map, updated_at: new Date().toISOString() },
        { onConflict: 'tenant_id,kind,signature' },
      )
      .select('id')
      .single()
    if (error) {
      flash(`The mapping was not saved: ${error.message}`, false)
      return false
    }
    setProfile({ id: data.id, name })
    return true
  }
  async function apply() {
    setBusy(true)
    await save()
    // Let the button repaint before the heavy work
    setTimeout(() => {
      try {
        onApply(applyMapping(rows, map))
      } finally {
        setBusy(false)
      }
    }, 30)
  }

  const sel: React.CSSProperties = {
    background: 'var(--byk-bg)',
    border: '1px solid var(--byk-border)',
    color: C.text,
    borderRadius: 6,
    padding: '6px 8px',
    fontFamily: exo,
    fontSize: 13,
    width: '100%',
  }
  const th: React.CSSProperties = {
    padding: '6px 10px',
    textAlign: 'left',
    fontFamily: mono,
    fontSize: 11,
    color: C.faint,
    letterSpacing: '0.03em',
    fontWeight: 400,
    borderBottom: '1px solid var(--byk-border)',
  }
  const td: React.CSSProperties = {
    padding: '6px 10px',
    fontFamily: exo,
    fontSize: 13,
    color: C.sec,
    borderBottom: '1px solid var(--byk-border)',
    verticalAlign: 'middle',
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      kicker="MATCH THE COLUMNS"
      title={fileName.toUpperCase()}
      footer={
        <>
          {onAi && (
            <Btn variant="ghost" color={C.purple} onClick={onAi} title="Small files only">
              LET AI READ IT INSTEAD
            </Btn>
          )}
          <span style={{ marginRight: 'auto' }} />
          <Btn variant="ghost" color={C.muted} onClick={onClose}>
            CANCEL
          </Btn>
          <Btn disabled={busy || missing.length > 0 || unmappedUom.length > 0} onClick={apply}>
            {busy ? 'CHECKING…' : `CHECK ${body.length.toLocaleString()} ROWS`}
          </Btn>
        </>
      }
    >
      <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.5 }}>
        {rows.length.toLocaleString()} rows × {ncols} columns. Pick the column for each field once; the mapping is saved
        for this company and filled in automatically next time a file with the same layout is uploaded. Nothing is saved
        to orders until you import on the next screen.
      </div>
      {note && (
        <div
          style={{
            border: `1px solid ${C.amber}55`,
            borderRadius: 8,
            padding: '8px 12px',
            fontFamily: exo,
            fontSize: 13,
            color: C.amber,
          }}
        >
          {note}
        </div>
      )}

      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        <label
          style={{
            display: 'flex',
            gap: 8,
            alignItems: 'center',
            fontFamily: exo,
            fontSize: 13,
            color: C.sec,
            cursor: 'pointer',
          }}
        >
          <input
            type="checkbox"
            checked={map.headerRow}
            onChange={e => setMap(m => ({ ...m, headerRow: e.target.checked }))}
          />{' '}
          First row is column titles
        </label>
        <label
          style={{
            display: 'flex',
            gap: 8,
            alignItems: 'center',
            fontFamily: exo,
            fontSize: 13,
            color: C.sec,
            cursor: 'pointer',
          }}
        >
          <input
            type="checkbox"
            checked={map.skipNoItemCode}
            onChange={e => setMap(m => ({ ...m, skipNoItemCode: e.target.checked }))}
          />{' '}
          Skip lines without an item code
        </label>
        <span style={{ flex: 1 }} />
        <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>MAPPING NAME</span>
        <div style={{ width: 220 }}>
          <Input
            value={profile?.name || ''}
            onChange={e => setProfile(p => ({ ...(p || {}), name: e.target.value }))}
          />
        </div>
        {profile?.id && <span style={{ fontFamily: mono, fontSize: 12, color: C.green }}>SAVED MAPPING LOADED</span>}
      </div>

      <div style={{ border: '1px solid var(--byk-border)', borderRadius: 8, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 760 }}>
          <thead>
            <tr>
              {['PORTAL FIELD', 'TAKE IT FROM', 'EXAMPLES FROM THE FILE'].map(h => (
                <th key={h} style={th}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {FIELDS.map(f => {
              const s = map.fields[f.key]
              const v = s ? (s.fixed !== undefined ? 'fixed' : String(s.col)) : ''
              return (
                <tr key={f.key}>
                  <td style={{ ...td, color: C.text, width: 230 }}>
                    {f.label}
                    {f.required && <span style={{ color: C.red }}> *</span>}
                    {f.hint && <div style={{ fontSize: 12, color: C.faint }}>{f.hint}</div>}
                  </td>
                  <td style={{ ...td, width: 300 }}>
                    <select
                      aria-label={`Source for ${f.label}`}
                      value={v}
                      onChange={e => setField(f.key, e.target.value)}
                      style={sel}
                    >
                      <option value="">— not in the file —</option>
                      <option value="fixed">Same value for every row…</option>
                      {Array.from({ length: ncols }, (_, i) => (
                        <option key={i} value={i}>
                          {colName(i)} · {title(i).slice(0, 40)}
                        </option>
                      ))}
                    </select>
                    {s?.fixed !== undefined && (
                      <input
                        aria-label={`Value for ${f.label}`}
                        value={s.fixed}
                        placeholder="Value for every row"
                        onChange={e =>
                          setMap(m => ({ ...m, fields: { ...m.fields, [f.key]: { fixed: e.target.value } } }))
                        }
                        style={{ ...sel, marginTop: 4 }}
                      />
                    )}
                  </td>
                  <td style={{ ...td, fontSize: 13 }}>
                    {s?.col != null
                      ? sample(s.col).map(x => (
                          <div
                            key={x}
                            dir="auto"
                            style={{
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              maxWidth: 320,
                            }}
                          >
                            {x}
                          </div>
                        ))
                      : null}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {uomValues.length > 0 && (
        <div>
          <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em', margin: '4px 0 6px' }}>
            UOM IN THE FILE → PORTAL UOM
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 8 }}>
            {uomValues.map(u => (
              <label
                key={u.value}
                style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: exo, fontSize: 13, color: C.sec }}
              >
                <span style={{ flex: 1, color: map.uom[u.value] ? C.text : C.red }}>
                  {u.value} <span style={{ color: C.faint, fontSize: 12 }}>({u.count.toLocaleString()})</span>
                </span>
                <select
                  aria-label={`Portal UOM for ${u.value}`}
                  value={map.uom[u.value] || ''}
                  onChange={e => setMap(m => ({ ...m, uom: { ...m.uom, [u.value]: e.target.value } }))}
                  style={{ ...sel, width: 90 }}
                >
                  <option value="">—</option>
                  {uomCodes.map(c => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </div>
      )}
      {(missing.length > 0 || unmappedUom.length > 0) && (
        <div style={{ fontFamily: exo, fontSize: 13, color: C.red }}>
          {missing.length > 0 && <div>Still needed: {missing.join(', ')}.</div>}
          {unmappedUom.length > 0 && <div>Pick a portal UOM for: {unmappedUom.map(u => u.value).join(', ')}.</div>}
        </div>
      )}
    </Drawer>
  )
}
