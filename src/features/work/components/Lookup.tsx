'use client'
import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { lookupAppTables, lookupLists } from '../data/reads'
import { findRows } from '../data/lookupRows'
import { Btn, C, Field, Input, Select, exo, mono } from '@/shared/ui/kit'
import { rowsOf, unread } from '@/shared/lib/answers'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { cfgFor, isAppTable, isFiltered, type LookupCfg, type SourceTable } from '../lib/lookupCfg'
import { columnChoices } from '../lib/columnNames'
import { isRtl } from '@/shared/lib/direction'

export interface LookupRow {
  row_key: string
  data: Record<string, unknown>
}

const valueOf = (cfg: LookupCfg, r: LookupRow) => String((cfg.value ? r.data?.[cfg.value] : null) ?? r.row_key)
const labelOf = (cfg: LookupCfg, r: LookupRow) =>
  cfg.show
    .map(c => r.data?.[c])
    .filter(v => v !== undefined && v !== null && v !== '')
    .join(' · ')

const searchHint = (cfg: LookupCfg) => (isAppTable(cfg.table) ? 'Search…' : `Search ${cfg.table}…`)

type PickerProps = {
  cfg: LookupCfg
  value: string
  onChange: (v: string, row: LookupRow | null) => void
  filterVal?: string
  disabled?: boolean
  accent?: string
  /** Its name for a screen reader */
  label?: string
  /** Inside a table that scrolls: the list lies over the page, so the table does not cut it off */
  over?: boolean
}
type Supabase = ReturnType<typeof createClient>

/** The words that belong to the chosen value */
function useLabel(supabase: Supabase, cfg: LookupCfg, value: string) {
  const [label, setLabel] = useState('')
  const showKey = cfg.show.join(',')
  useEffect(() => {
    if (!value) {
      setLabel('')
      return
    }
    let live = true
    findRows(supabase, cfg, { key: value }).then(({ data }) => {
      const r = ((data || []) as LookupRow[])[0]
      if (live) setLabel(r ? labelOf(cfg, r) : '')
    })
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the table and shown columns, not the cfg object
  }, [value, cfg.table, showKey])

  return [label, setLabel] as const
}

/** The rows that fit the typed text, a moment after the last letter */
function useSearch(supabase: Supabase, cfg: LookupCfg, on: boolean, q: string, filterVal?: string) {
  const [rows, setRows] = useState<LookupRow[]>([])
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')
  const [hi, setHi] = useState(0)
  useEffect(() => {
    if (!on) return
    let live = true
    setBusy(true)
    setFailed('')
    setRows([]) // Enter must not choose from the answer to the text before
    const t = setTimeout(async () => {
      const answer = await findRows(supabase, cfg, { q, filterVal: isFiltered(cfg) ? filterVal : null })
      if (!live) return
      setFailed(unread(answer))
      setRows(rowsOf<LookupRow>(answer.data))
      setHi(0)
      setBusy(false)
    }, 220)
    return () => {
      live = false
      clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the table and filter value, not the cfg object
  }, [q, on, cfg.table, filterVal])

  return { rows, busy, failed, hi, setHi }
}

/** The picker: what is typed, found and chosen */
function useLookup({ cfg, value, onChange, filterVal }: PickerProps) {
  const supabase = createClient()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const blocked = isFiltered(cfg) && !filterVal
  const [label, setLabel] = useLabel(supabase, cfg, value)
  const found = useSearch(supabase, cfg, open && !blocked, q, filterVal)
  const { rows, hi, setHi } = found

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
  /** Up and down go through the list, Enter chooses, Escape and Tab close it */
  const keys: Record<string, (() => void) | undefined> = {
    ArrowDown: () => setHi(h => Math.min(h + 1, rows.length - 1)),
    ArrowUp: () => setHi(h => Math.max(h - 1, 0)),
    Enter: open && rows[hi] ? () => pick(rows[hi]) : undefined,
  }
  const onKeyDown = (e: React.KeyboardEvent) => {
    const doIt = keys[e.key]
    if (doIt) {
      e.preventDefault()
      doIt()
    } else if (e.key === 'Escape' || e.key === 'Tab') setOpen(false)
  }
  const type = (text: string) => {
    setQ(text)
    setOpen(true)
  }
  const chosen = label ? `${value} — ${label}` : value
  const hintText = blocked ? `Choose ${cfg.filter!.field.replace(/_/g, ' ')} first` : searchHint(cfg)
  return { ...found, box, open, blocked, hintText, pick, type, onKeyDown, shown: open ? q : value && chosen }
}
type Lookup = ReturnType<typeof useLookup>

const Clear = ({ pick }: { pick: Lookup['pick'] }) => (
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
)
type OptionProps = {
  r: LookupRow
  cfg: LookupCfg
  on: boolean
  accent: string
  point: () => void
  pick: Lookup['pick']
}
const Option = ({ r, cfg, on, accent, point, pick }: OptionProps) => (
  <button
    type="button"
    role="option"
    aria-selected={on}
    onMouseEnter={point}
    onMouseDown={e => {
      e.preventDefault()
      pick(r)
    }}
    style={{
      display: 'flex',
      gap: 10,
      width: '100%',
      textAlign: 'start',
      padding: '8px 12px',
      border: 'none',
      cursor: 'pointer',
      background: on ? `${accent}18` : 'transparent',
      borderBottom: `1px solid ${C.border}`,
    }}
  >
    <span style={{ fontFamily: mono, fontSize: 13, color: accent, minWidth: 70 }}>{valueOf(cfg, r)}</span>
    <span style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>{labelOf(cfg, r)}</span>
  </button>
)
function Results({ m, cfg, filterVal, accent }: { m: Lookup; cfg: LookupCfg; filterVal?: string; accent: string }) {
  const { failed, busy, rows, hi, setHi, pick } = m
  if (failed)
    return (
      <div role="alert" style={hint}>
        {failed}
      </div>
    )
  if (busy) return <div style={hint}>SEARCHING…</div>
  if (!rows.length) return <div style={hint}>{isFiltered(cfg) ? `NO MATCHES FOR ${filterVal}` : 'NO MATCHES'}</div>
  return rows.map((r, i) => (
    <Option key={r.row_key} {...{ r, cfg, accent, pick }} on={i === hi} point={() => setHi(i)} />
  ))
}

/** Where the list lies: under its field, or over the page at the place where the field is now */
function listPlace(over: boolean | undefined, field: HTMLElement | null): React.CSSProperties {
  const r = over ? field?.getBoundingClientRect() : undefined
  if (!r) return { position: 'absolute', zIndex: 30, insetInlineStart: 0, insetInlineEnd: 0, top: 'calc(100% + 4px)' }
  const width = Math.max(r.width, 300)
  const left = Math.max(Math.min(isRtl() ? r.right - width : r.left, window.innerWidth - width - 8), 8)
  return { position: 'fixed', zIndex: 1200, left, top: r.bottom + 4, width }
}

type FoundProps = { m: Lookup; cfg: LookupCfg; filterVal?: string; accent: string; over?: boolean }
function Found({ m, cfg, filterVal, accent, over }: FoundProps) {
  return (
    <div
      role="listbox"
      style={{
        ...listPlace(over, m.box.current),
        maxHeight: 280,
        overflowY: 'auto',
        background: C.surface,
        border: `1px solid ${C.line}`,
        borderRadius: 8,
        boxShadow: '0 12px 30px rgba(0,0,0,.35)',
      }}
    >
      <Results {...{ m, cfg, filterVal, accent }} />
      {m.rows.length === 30 && <div style={hint}>SHOWING FIRST 30 — TYPE TO NARROW</div>}
    </div>
  )
}

/** Search-as-you-type picker over a table of the app (respects the viewer's access) */
export function LookupInput(p: PickerProps) {
  const { cfg, value, filterVal, disabled, accent = C.blue, label = 'Search', over } = p
  const m = useLookup(p)
  const { open, blocked } = m
  return (
    <div ref={m.box} style={{ position: 'relative' }}>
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
          aria-label={label}
          disabled={disabled || blocked}
          value={m.shown}
          placeholder={m.hintText}
          onFocus={() => m.type('')}
          onChange={e => m.type(e.target.value)}
          onKeyDown={m.onKeyDown}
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
        {value && !disabled && <Clear pick={m.pick} />}
      </div>
      {open && !blocked && <Found {...{ m, cfg, filterVal, accent, over }} />}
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

// shown at once when the panel opens again; the list itself is read every time, so a renamed or new table appears
let lastTables: SourceTable[] = []

/** Choice in the list of fields that asks for a fixed value instead; no field key looks like this */
const FIXED = '='

interface Choice {
  value: string
  label: string
}
/** Builder panel: show only the rows with the value of another field, or with one fixed value */
function FilterChoice({
  cfg,
  onChange,
  colOpts,
  fieldOpts,
}: {
  cfg: LookupCfg
  onChange: (c: LookupCfg) => void
  colOpts: Choice[]
  fieldOpts: Choice[]
}) {
  return (
    <Field label="ONLY SOME OF THE ROWS (OPTIONAL)">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <Select
          value={cfg.filter?.col || ''}
          onChange={v => onChange({ ...cfg, filter: v ? { col: v, field: cfg.filter?.field || '' } : null })}
          placeholder="— no filter —"
          options={colOpts}
        />
        {cfg.filter?.col && (
          <Select
            value={cfg.filter.is === undefined ? cfg.filter.field : FIXED}
            onChange={v =>
              onChange({
                ...cfg,
                filter: { col: cfg.filter!.col, ...(v === FIXED ? { field: '', is: '' } : { field: v }) },
              })
            }
            placeholder="— equals the value of field… —"
            options={[{ value: FIXED, label: 'Always the same value' }, ...fieldOpts]}
          />
        )}
        {cfg.filter?.is !== undefined && (
          <Input
            aria-label="Value"
            placeholder="Value, for example Y"
            value={cfg.filter.is}
            onChange={e => onChange({ ...cfg, filter: { ...cfg.filter!, is: e.target.value } })}
          />
        )}
      </div>
    </Field>
  )
}

type FillProps = {
  cfg: LookupCfg
  onChange: (c: LookupCfg) => void
  colOpts: { value: string; label: string }[]
  fieldOpts: { value: string; label: string }[]
  accent: string
}
function AutoFill({ cfg, onChange, colOpts, fieldOpts, accent }: FillProps) {
  return (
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
              onChange={v => onChange({ ...cfg, fill: cfg.fill!.map((x, j) => (j === i ? { ...x, col: v } : x)) })}
              placeholder="column"
              options={colOpts}
            />
            <span style={{ color: C.muted, fontSize: 13, textAlign: 'center' }} className="byk-flip">
              →
            </span>
            <Select
              value={m.field}
              onChange={v => onChange({ ...cfg, fill: cfg.fill!.map((x, j) => (j === i ? { ...x, field: v } : x)) })}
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
  )
}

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
  const [tables, setTables] = useState(lastTables)
  const [why, setWhy] = useState('')
  const [round, setRound] = useState(0)
  useEffect(() => {
    let live = true
    Promise.all([lookupLists(supabase), lookupAppTables(supabase)]).then(([lists, others]) => {
      const missing = unread(lists, others)
      if (!missing) lastTables = [...rowsOf<SourceTable>(lists.data), ...rowsOf<SourceTable>(others.data)]
      if (!live) return
      setWhy(missing)
      setTables(lastTables)
    })
    return () => {
      live = false
    }
  }, [supabase, round])
  const t = tables.find(x => x.code === cfg.table)
  const { options: colOpts, shown } = columnChoices(cfg, t?.cols || [])
  const fieldOpts = otherFields.map(f => ({ value: f.key, label: `${f.label} (${f.key})` }))

  const hidden = t?.access && (t.access.int === 'N' || t.access.ext === 'N')
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <NoAnswer why={why} again={() => setRound(n => n + 1)} />
      <Field label="SOURCE TABLE" required>
        <Select
          value={cfg.table}
          onChange={code => onChange(cfgFor(tables, code))}
          placeholder="— choose a table —"
          options={tables.map(x => ({
            value: x.code,
            label: isAppTable(x.code) ? x.title : `${x.code} — ${x.title}`,
            group: x.grp,
          }))}
        />
      </Field>
      {hidden && (
        <div style={{ fontFamily: exo, fontSize: 13, color: C.amber, lineHeight: 1.5 }}>
          External users have no access to this table, so they will see an empty list here.
        </div>
      )}
      {isAppTable(cfg.table) && (
        <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.5 }}>
          Everyone sees only the rows of this table that they may open in the app.
        </div>
      )}
      {t && (
        <>
          <Field label="VALUE SAVED IN THE RECORD">
            <Select value={cfg.value} onChange={v => onChange({ ...cfg, value: v })} options={colOpts} />
          </Field>
          <Field label="COLUMNS SHOWN WHEN PICKING">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
              {shown.map(({ value: c, label }) => {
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
                    {label}
                  </button>
                )
              })}
            </div>
          </Field>
          <FilterChoice cfg={cfg} onChange={onChange} colOpts={colOpts} fieldOpts={fieldOpts} />
          <AutoFill {...{ cfg, onChange, colOpts, fieldOpts, accent }} />
        </>
      )}
    </div>
  )
}
