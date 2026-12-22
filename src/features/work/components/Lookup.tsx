'use client'
import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { lookupTables } from '../data/reads'
import { mdxLookup } from '../data/work'
import { Btn, C, Field, Select, exo, mono } from '@/shared/ui/kit'

/** Settings of a "Data lookup" form field, stored in step_form_fields.options */
export interface LookupCfg {
  table: string // master-data table code, e.g. CUS
  value: string // column whose value is saved, e.g. CUS_CODE
  show: string[] // columns shown to the user, e.g. [CUS_NAME]
  filter?: { col: string; field: string } | null // only rows where col = value of another form field
  fill?: { col: string; field: string }[] // copy these columns into other fields when a row is picked
}
export interface LookupRow {
  row_key: string
  data: Record<string, unknown>
}

export function lookupCfg(options: unknown, table?: string | null): LookupCfg | null {
  const o =
    options && !Array.isArray(options) && typeof options === 'object'
      ? (options as { table?: unknown; value?: string; show?: unknown; filter?: LookupCfg['filter']; fill?: unknown })
      : null
  const t = (o?.table || table || '').toString()
  if (!t) return null
  return {
    table: t,
    value: o?.value || '',
    show: Array.isArray(o?.show) ? (o.show as string[]) : [],
    filter: o?.filter || null,
    fill: Array.isArray(o?.fill) ? (o.fill as NonNullable<LookupCfg['fill']>) : [],
  }
}

const valueOf = (cfg: LookupCfg, r: LookupRow) => String((cfg.value && r.data?.[cfg.value]) ?? r.row_key)
const labelOf = (cfg: LookupCfg, r: LookupRow) =>
  cfg.show
    .map(c => r.data?.[c])
    .filter(v => v !== undefined && v !== null && v !== '')
    .join(' · ')

/** Search-as-you-type picker over a master-data table (respects the viewer's access) */
export function LookupInput({
  cfg,
  value,
  onChange,
  filterVal,
  disabled,
  accent = C.blue,
}: {
  cfg: LookupCfg
  value: string
  onChange: (v: string, row: LookupRow | null) => void
  filterVal?: string
  disabled?: boolean
  accent?: string
}) {
  const supabase = createClient()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState<LookupRow[]>([])
  const [busy, setBusy] = useState(false)
  const [label, setLabel] = useState('')
  const [hi, setHi] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const needsFilter = !!cfg.filter?.col && !!cfg.filter?.field
  const blocked = needsFilter && !filterVal
  const showKey = cfg.show.join(',')

  // label for the current value
  useEffect(() => {
    if (!value) {
      setLabel('')
      return
    }
    let live = true
    mdxLookup(supabase, { p_code: cfg.table, p_key: value, p_limit: 1 }).then(({ data }) => {
      const r = ((data || []) as LookupRow[])[0]
      if (live) setLabel(r ? labelOf(cfg, r) : '')
    })
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the table and shown columns, not the cfg object
  }, [value, cfg.table, showKey])

  // search
  useEffect(() => {
    if (!open || blocked) return
    let live = true
    setBusy(true)
    const t = setTimeout(async () => {
      const { data } = await mdxLookup(supabase, {
        p_code: cfg.table,
        p_q: q || null,
        p_filter_col: needsFilter ? cfg.filter!.col : null,
        p_filter_val: needsFilter ? filterVal || null : null,
        p_limit: 30,
      })
      if (!live) return
      setRows((data || []) as LookupRow[])
      setHi(0)
      setBusy(false)
    }, 220)
    return () => {
      live = false
      clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the table and filter value, not the cfg object
  }, [q, open, cfg.table, filterVal, blocked])

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [])

  function pick(r: LookupRow | null) {
    onChange(r ? valueOf(cfg, r) : '', r)
    setLabel(r ? labelOf(cfg, r) : '')
    setQ('')
    setOpen(false)
  }

  return (
    <div ref={box} style={{ position: 'relative' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          background: C.bg,
          border: `1px solid ${open ? accent : C.border}`,
          borderRadius: 6,
          padding: '0 10px',
          opacity: disabled ? 0.6 : 1,
        }}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={C.muted} strokeWidth="2" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          aria-label="Search master data"
          disabled={disabled || blocked}
          value={open ? q : value ? `${value}${label ? ' — ' + label : ''}` : ''}
          placeholder={blocked ? `Choose ${cfg.filter!.field.replace(/_/g, ' ')} first` : `Search ${cfg.table}…`}
          onFocus={() => {
            setOpen(true)
            setQ('')
          }}
          onChange={e => {
            setQ(e.target.value)
            setOpen(true)
          }}
          onKeyDown={e => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setHi(h => Math.min(h + 1, rows.length - 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setHi(h => Math.max(h - 1, 0))
            } else if (e.key === 'Enter' && open && rows[hi]) {
              e.preventDefault()
              pick(rows[hi])
            } else if (e.key === 'Escape') setOpen(false)
          }}
          style={{
            flex: 1,
            minWidth: 0,
            background: 'transparent',
            border: 'none',
            outline: 'none',
            color: C.text,
            fontFamily: exo,
            fontSize: 14,
            padding: '9px 0',
          }}
        />
        {value && !disabled && (
          <button
            type="button"
            aria-label="Clear"
            onClick={() => pick(null)}
            style={{
              background: 'transparent',
              border: 'none',
              color: C.muted,
              cursor: 'pointer',
              fontSize: 14,
              padding: 2,
            }}
          >
            ×
          </button>
        )}
      </div>
      {open && !blocked && (
        <div
          role="listbox"
          style={{
            position: 'absolute',
            zIndex: 30,
            left: 0,
            right: 0,
            top: 'calc(100% + 4px)',
            maxHeight: 280,
            overflowY: 'auto',
            background: C.surface,
            border: `1px solid ${C.line}`,
            borderRadius: 8,
            boxShadow: '0 12px 30px rgba(0,0,0,.35)',
          }}
        >
          {busy && rows.length === 0 ? (
            <div style={hint}>SEARCHING…</div>
          ) : rows.length === 0 ? (
            <div style={hint}>NO MATCHES{needsFilter ? ` FOR ${filterVal}` : ''}</div>
          ) : (
            rows.map((r, i) => (
              <button
                type="button"
                role="option"
                aria-selected={i === hi}
                key={r.row_key}
                onMouseEnter={() => setHi(i)}
                onMouseDown={e => {
                  e.preventDefault()
                  pick(r)
                }}
                style={{
                  display: 'flex',
                  gap: 10,
                  width: '100%',
                  textAlign: 'left',
                  padding: '8px 12px',
                  border: 'none',
                  cursor: 'pointer',
                  background: i === hi ? `${accent}18` : 'transparent',
                  borderBottom: `1px solid ${C.border}`,
                }}
              >
                <span style={{ fontFamily: mono, fontSize: 13, color: accent, minWidth: 70 }}>{valueOf(cfg, r)}</span>
                <span style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>{labelOf(cfg, r)}</span>
              </button>
            ))
          )}
          {rows.length === 30 && <div style={hint}>SHOWING FIRST 30 — TYPE TO NARROW</div>}
        </div>
      )}
    </div>
  )
}
const hint: React.CSSProperties = {
  padding: '10px 12px',
  fontFamily: mono,
  fontSize: 12,
  color: C.muted,
  letterSpacing: '0.03em',
}

interface MdxTable {
  id: string
  code: string
  title: string
  grp: string
  cols: { n: string }[]
  key_cols: string[]
  access: { lm: string; int: string; ext: string } | null
}
let tableCache: MdxTable[] | null = null

/** Builder panel: choose source table, stored column, shown columns, filter and auto-fill */
export function LookupSettings({
  cfg,
  onChange,
  otherFields,
  accent,
}: {
  cfg: LookupCfg
  onChange: (c: LookupCfg) => void
  otherFields: { key: string; label: string }[]
  accent: string
}) {
  const supabase = createClient()
  const [tables, setTables] = useState<MdxTable[]>(tableCache || [])
  useEffect(() => {
    if (tableCache) return
    lookupTables(supabase).then(({ data }) => {
      tableCache = (data || []) as MdxTable[]
      setTables(tableCache)
    })
  }, [supabase])
  const t = tables.find(x => x.code === cfg.table)
  const cols = (t?.cols || []).map(c => c.n)
  const colOpts = cols.map(c => ({ value: c, label: c }))
  const fieldOpts = otherFields.map(f => ({ value: f.key, label: `${f.label} (${f.key})` }))

  function setTable(code: string) {
    const nt = tables.find(x => x.code === code)
    const nc = (nt?.cols || []).map(c => c.n)
    const show = nc.find(c => /_(NAME|DESC)$/.test(c)) || nc.find(c => c !== nt?.key_cols?.[0]) || ''
    onChange({ table: code, value: nt?.key_cols?.[0] || nc[0] || '', show: show ? [show] : [], filter: null, fill: [] })
  }

  const hidden = t?.access && (t.access.int === 'N' || t.access.ext === 'N')
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <Field label="SOURCE TABLE" required>
        <Select
          value={cfg.table}
          onChange={setTable}
          placeholder="— choose a master-data table —"
          options={tables.map(x => ({ value: x.code, label: `${x.code} — ${x.title}`, group: x.grp }))}
        />
      </Field>
      {hidden && (
        <div style={{ fontFamily: exo, fontSize: 13, color: C.amber, lineHeight: 1.5 }}>
          External users have no access to this table, so they will see an empty list here.
        </div>
      )}
      {t && (
        <>
          <Field label="VALUE SAVED IN THE RECORD">
            <Select value={cfg.value} onChange={v => onChange({ ...cfg, value: v })} options={colOpts} />
          </Field>
          <Field label="COLUMNS SHOWN WHEN PICKING">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
              {cols
                .filter(c => c !== cfg.value)
                .map(c => {
                  const on = cfg.show.includes(c)
                  return (
                    <button
                      type="button"
                      key={c}
                      aria-pressed={on}
                      onClick={() => onChange({ ...cfg, show: on ? cfg.show.filter(x => x !== c) : [...cfg.show, c] })}
                      style={{
                        fontFamily: mono,
                        fontSize: 12,
                        padding: '4px 7px',
                        borderRadius: 4,
                        cursor: 'pointer',
                        border: `1px solid ${on ? accent : C.line}`,
                        background: on ? `${accent}20` : 'transparent',
                        color: on ? accent : C.muted,
                      }}
                    >
                      {c}
                    </button>
                  )
                })}
            </div>
          </Field>
          <Field label="ONLY ROWS MATCHING ANOTHER FIELD (OPTIONAL)">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <Select
                value={cfg.filter?.col || ''}
                onChange={v => onChange({ ...cfg, filter: v ? { col: v, field: cfg.filter?.field || '' } : null })}
                placeholder="— no filter —"
                options={colOpts}
              />
              {cfg.filter?.col && (
                <Select
                  value={cfg.filter.field}
                  onChange={v => onChange({ ...cfg, filter: { col: cfg.filter!.col, field: v } })}
                  placeholder="— equals the value of field… —"
                  options={fieldOpts}
                />
              )}
            </div>
          </Field>
          <Field label="WHEN PICKED, FILL OTHER FIELDS">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {(cfg.fill || []).map((m, i) => (
                <div
                  key={i}
                  className="byk-keepgrid"
                  style={{ display: 'grid', gridTemplateColumns: '1fr 14px 1fr 24px', gap: 4, alignItems: 'center' }}
                >
                  <Select
                    value={m.col}
                    onChange={v =>
                      onChange({ ...cfg, fill: cfg.fill!.map((x, j) => (j === i ? { ...x, col: v } : x)) })
                    }
                    placeholder="column"
                    options={colOpts}
                  />
                  <span style={{ color: C.muted, fontSize: 13, textAlign: 'center' }}>→</span>
                  <Select
                    value={m.field}
                    onChange={v =>
                      onChange({ ...cfg, fill: cfg.fill!.map((x, j) => (j === i ? { ...x, field: v } : x)) })
                    }
                    placeholder="field"
                    options={fieldOpts}
                  />
                  <button
                    type="button"
                    aria-label="Remove auto-fill"
                    onClick={() => onChange({ ...cfg, fill: cfg.fill!.filter((_, j) => j !== i) })}
                    style={{
                      background: 'transparent',
                      border: `1px solid ${C.line}`,
                      borderRadius: 4,
                      color: C.red,
                      cursor: 'pointer',
                      height: 24,
                    }}
                  >
                    ×
                  </button>
                </div>
              ))}
              <Btn
                small
                variant="ghost"
                color={accent}
                onClick={() => onChange({ ...cfg, fill: [...(cfg.fill || []), { col: '', field: '' }] })}
              >
                + ADD AUTO-FILL
              </Btn>
            </div>
          </Field>
        </>
      )}
    </div>
  )
}
