'use client'
// Company-specific columns (Portal Customer columns beside ByKonsol's locked columns)
import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import { createClient } from '@/infra/supabase/client'
import { Btn, C, Input, mono, exo, errMsg } from '@/shared/ui/kit'
import type { Db } from '@/infra/supabase/types'
import { recordOf } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { companyColumns, tableColumnRemove, tableColumnSave, tableColumns } from '../data/columns'

const CC_TARGETS = ['ITM', 'PRT', 'VND', 'CUS', 'LSP', 'LOC', 'PO', 'PO_LINE', 'SO', 'SO_LINE']
type CCol = {
  id?: string
  col_key: string
  label: string
  col_type: 'text' | 'number' | 'date' | 'yesno' | 'list'
  options: string[]
  is_required: boolean
  position: number
}
export const blankV = (v: unknown) => v === null || v === undefined || v === ''
const TYPES: { v: CCol['col_type']; l: string }[] = [
  { v: 'text', l: 'Text' },
  { v: 'number', l: 'Number' },
  { v: 'date', l: 'Date' },
  { v: 'yesno', l: 'Yes / No' },
  { v: 'list', l: 'List' },
]
const CO = '#6366F1'
type CustomCol = { id: string; label: string; type: CCol['col_type']; options?: string[] | null; required?: boolean }
type ColInfo = { can_edit: boolean; mandatory: { key: string }[]; custom: CustomCol[] }

type CColRow = CCol & { target: string }
async function fetchCols(supabase: Db, tenant?: string | null, target?: string): Promise<CColRow[]> {
  try {
    const { data, error } = await companyColumns(supabase, tenant, target)
    if (error) return []
    return (data || []).map(r => ({
      ...r,
      id: r.id ?? undefined,
      target: r.target ?? '',
      col_type: r.col_type as CCol['col_type'],
      options: Array.isArray(r.options) ? r.options.map(String) : [],
    })) as CColRow[]
  } catch {
    return []
  }
}

/** Adds the company's own columns to Master Data tables (marked cx, shown by label). */
export async function withCompanyCols<T extends { code: string; cols: { cx?: boolean }[] }>(
  supabase: Db,
  list: T[],
  tenant?: string | null,
): Promise<T[]> {
  if (!tenant || !list.some(t => CC_TARGETS.includes(t.code))) return list
  const all = await fetchCols(supabase, tenant)
  if (!all.length) return list
  return list.map(t => {
    const mine = all.filter(c => c.target === t.code)
    if (!mine.length) return t
    return {
      ...t,
      cols: [
        ...t.cols.filter(c => !c.cx),
        ...mine.map(c => ({
          n: c.col_key,
          t: c.col_type,
          ...(c.col_type === 'list' && c.options.length ? { list: c.options } : {}),
          ...(c.is_required ? { req: true } : {}),
          cx: true,
          label: c.label,
        })),
      ],
    }
  })
}

/** Company column values already on a row that this screen does not show: kept on save. */
export function keepCompanyVals<V>(
  old: Record<string, V> | undefined | null,
  cols: { n: string }[],
): Record<string, V> {
  const shown = new Set(cols.map(c => c.n))
  return Object.fromEntries(Object.entries(old || {}).filter(([k]) => k.startsWith('X_') && !shown.has(k)))
}

/** The company's columns for one table (e.g. PO, PO_LINE), with a reload. */
export function useCompanyCols(supabase: Db, target: string, tenant?: string | null): [CCol[], () => void] {
  const [cols, setCols] = useState<CCol[]>([])
  const latest = useLatest()
  const load = useCallback(() => {
    const current = latest()
    if (!tenant) {
      setCols([])
      return
    }
    fetchCols(supabase, tenant, target).then(own => current() && setCols(own))
  }, [supabase, target, tenant, latest])
  useEffect(() => {
    load()
  }, [load])
  return [cols, load]
}

const inStyle: CSSProperties = {
  background: C.bg,
  color: C.text,
  border: `1px solid ${C.border}`,
  borderRadius: 6,
  padding: '6px 8px',
  fontFamily: exo,
  fontSize: 13,
  width: '100%',
}

export function CompanyCellInput({
  col,
  value,
  onChange,
  disabled,
  style,
}: {
  col: CCol
  value: unknown
  onChange: (v: string) => void
  disabled?: boolean
  style?: CSSProperties
}) {
  const v = value ?? ''
  const st = { ...inStyle, ...(style || {}) }
  if (col.col_type === 'yesno' || (col.col_type === 'list' && col.options.length)) {
    const opts =
      col.col_type === 'yesno'
        ? [
            { v: 'Y', l: 'Yes' },
            { v: 'N', l: 'No' },
          ]
        : col.options.map(o => ({ v: o, l: o }))
    return (
      <select
        aria-label={col.label}
        value={String(v)}
        disabled={disabled}
        onChange={e => onChange(e.target.value)}
        style={st}
      >
        <option value="">—</option>
        {opts.map(o => (
          <option key={o.v} value={o.v}>
            {o.l}
          </option>
        ))}
      </select>
    )
  }
  return (
    <input
      aria-label={col.label}
      value={String(v)}
      disabled={disabled}
      type={col.col_type === 'date' ? 'date' : 'text'}
      inputMode={col.col_type === 'number' ? 'decimal' : undefined}
      onChange={e => onChange(e.target.value)}
      style={st}
    />
  )
}

/** Order header fields for the company's own columns. */
export function CompanyFields({
  cols,
  values,
  onChange,
  disabled,
}: {
  cols: CCol[]
  values: Record<string, unknown>
  onChange: (v: Record<string, unknown>) => void
  disabled?: boolean
}) {
  if (!cols.length) return null
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
      {cols.map(c => (
        <label key={c.col_key} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ fontFamily: mono, fontSize: 12, color: CO, letterSpacing: '0.03em' }}>
            {c.label.toUpperCase()}
            {c.is_required ? ' *' : ''}
          </span>
          <CompanyCellInput
            col={c}
            value={values?.[c.col_key]}
            disabled={disabled}
            onChange={v => onChange({ ...(values || {}), [c.col_key]: v })}
          />
        </label>
      ))}
    </div>
  )
}

/** Read-only list of company column values. */
export function CompanyValues({ cols, values }: { cols: CCol[]; values?: Record<string, unknown> | null }) {
  const shown = cols.filter(c => !blankV(values?.[c.col_key]))
  if (!shown.length) return null
  return (
    <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginTop: 8 }}>
      {shown.map(c => (
        <span key={c.col_key} style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>
          <span style={{ fontFamily: mono, fontSize: 11, color: CO, marginRight: 6 }}>{c.label.toUpperCase()}</span>
          {c.col_type === 'yesno' ? (values![c.col_key] === 'Y' ? 'Yes' : 'No') : String(values![c.col_key])}
        </span>
      ))}
    </div>
  )
}

const TITLE: Record<string, string> = {
  ITM: 'GOODS & SERVICES',
  PRT: 'EXTERNAL ORGANIZATIONS',
  VND: 'VENDORS',
  CUS: 'CUSTOMERS',
  LSP: 'LSPS',
  LOC: 'LOCATIONS',
  PO: 'PURCHASE ORDERS',
  PO_LINE: 'PURCHASE ORDER GOODS & SERVICES',
  SO: 'SALES ORDERS',
  SO_LINE: 'SALES ORDER GOODS & SERVICES',
}

/** One column of the organization, with EDIT and REMOVE */
function OwnColumn({
  c,
  busy,
  onEdit,
  onRemove,
}: {
  c: CustomCol
  busy: boolean
  onEdit: () => void
  onRemove: () => void
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        border: `1px solid ${C.border}`,
        borderRadius: 6,
        padding: '8px 10px',
      }}
    >
      <span style={{ fontFamily: exo, fontSize: 14, color: C.text, flex: 1 }}>
        {c.label}
        {c.required ? ' *' : ''}
      </span>
      <span style={{ fontFamily: mono, fontSize: 11, color: C.faint }}>
        {(TYPES.find(t => t.v === c.type)?.l || c.type).toUpperCase()}
      </span>
      <Btn small variant="ghost" color={C.sec} disabled={busy} onClick={onEdit}>
        EDIT
      </Btn>
      <Btn small variant="ghost" color={C.red} disabled={busy} onClick={onRemove}>
        REMOVE
      </Btn>
    </div>
  )
}

/** "+ COLUMNS" button and panel: ByKonsol columns are locked; the company adds, edits and removes its own. */
export default function CompanyColumnsButton({
  code,
  onChanged,
  small,
}: {
  code: string
  onChanged?: () => void
  small?: boolean
}) {
  const [supabase] = useState(() => createClient())
  const [info, setInfo] = useState<ColInfo | null>(null)
  const [open, setOpen] = useState(false)
  const [f, setF] = useState<{
    id?: string
    label: string
    type: CCol['col_type']
    options: string
    required: boolean
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ t: string; ok: boolean } | null>(null)
  const target = code.toUpperCase()
  const latest = useLatest()
  const load = useCallback(async () => {
    const current = latest()
    if (!CC_TARGETS.includes(target)) return
    const { data, error } = await tableColumns(supabase, { p_target: target })
    if (current() && !error && data) setInfo(recordOf<ColInfo>(data))
  }, [supabase, target, latest])
  useEffect(() => {
    // the columns of another table are not shown under this one
    setInfo(null)
    setF(null)
    void load()
  }, [load])
  useEffect(() => {
    if (!open) return
    // on the whole page: the button that had the focus goes away when a column is saved
    const close = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', close)
    return () => document.removeEventListener('keydown', close)
  }, [open])
  if (!CC_TARGETS.includes(target) || !info?.can_edit) return null

  async function save() {
    if (!f) return
    if (!f.label.trim()) {
      setMsg({ t: 'Give the column a name', ok: false })
      return
    }
    const options =
      f.type === 'list'
        ? f.options
            .split(',')
            .map(s => s.trim())
            .filter(Boolean)
        : []
    if (f.type === 'list' && !options.length) {
      setMsg({ t: 'Type the list choices, separated by commas', ok: false })
      return
    }
    setBusy(true)
    const { error } = await tableColumnSave(supabase, {
      p_target: target,
      p_label: f.label.trim(),
      p_type: f.type,
      p_options: options,
      p_required: f.required,
      p_id: f.id || null,
      p_position: null,
    })
    setBusy(false)
    if (error) {
      setMsg({ t: errMsg(error), ok: false })
      return
    }
    setMsg({ t: `${f.label.trim()} saved`, ok: true })
    setF(null)
    await load()
    onChanged?.()
  }
  async function remove(c: CustomCol) {
    if (
      !window.confirm(
        `Remove the column ${c.label}? Values already typed stay stored and come back if you add it again.`,
      )
    )
      return
    setBusy(true)
    const { error } = await tableColumnRemove(supabase, { p_id: c.id })
    setBusy(false)
    if (error) {
      setMsg({ t: errMsg(error), ok: false })
      return
    }
    setMsg({ t: `${c.label} removed`, ok: true })
    setF(now => (now?.id === c.id ? null : now)) // it was open to be changed
    await load()
    onChanged?.()
  }

  const lab: CSSProperties = { fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }
  return (
    <>
      <Btn
        small={small}
        variant="ghost"
        color={CO}
        onClick={() => {
          setOpen(true)
          setMsg(null)
        }}
      >
        + COLUMNS
      </Btn>
      {open && (
        <div
          role="presentation"
          onClick={e => e.target === e.currentTarget && setOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.45)',
            zIndex: 2000,
            display: 'flex',
            justifyContent: 'flex-end',
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="COLUMNS"
            style={{
              width: 'min(520px, 100vw)',
              height: '100%',
              background: C.surface,
              borderLeft: `1px solid ${C.border}`,
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div style={{ padding: '18px 20px', borderBottom: `1px solid ${C.border}` }}>
              <div style={lab}>{TITLE[target] || target} · COLUMNS</div>
              <div style={{ fontFamily: exo, fontSize: 18, fontWeight: 700, color: C.text, marginTop: 4 }}>
                Your organization&apos;s columns
              </div>
              <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 6, lineHeight: 1.6 }}>
                ByKonsol columns are locked and cannot be removed. Columns you add here are seen only by your
                organization.
              </div>
            </div>
            <div style={{ flex: 1, overflowY: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
              {msg && <div style={{ fontFamily: exo, fontSize: 13, color: msg.ok ? C.green : C.red }}>{msg.t}</div>}
              <div style={lab}>{`YOUR COLUMNS (${info.custom.length})`}</div>
              {info.custom.length === 0 && (
                <div style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>None yet.</div>
              )}
              {info.custom.map(c => (
                <OwnColumn
                  key={c.id}
                  c={c}
                  busy={busy}
                  onRemove={() => remove(c)}
                  onEdit={() =>
                    setF({
                      id: c.id,
                      label: c.label,
                      type: c.type,
                      options: (c.options || []).join(', '),
                      required: !!c.required,
                    })
                  }
                />
              ))}
              {f ? (
                <div
                  style={{
                    border: `1px dashed ${CO}`,
                    borderRadius: 8,
                    padding: 12,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div style={lab}>{f.id ? 'EDIT COLUMN' : 'NEW COLUMN'}</div>
                  <Input
                    value={f.label}
                    placeholder="Column name, e.g. Supplier grade"
                    onChange={e => setF({ ...f, label: e.target.value })}
                  />
                  <select
                    aria-label="Type"
                    value={f.type}
                    onChange={e => setF({ ...f, type: e.target.value as CCol['col_type'] })}
                    style={inStyle}
                  >
                    {TYPES.map(t => (
                      <option key={t.v} value={t.v}>
                        {t.l}
                      </option>
                    ))}
                  </select>
                  {f.type === 'list' && (
                    <Input
                      value={f.options}
                      placeholder="Choices, separated by commas"
                      onChange={e => setF({ ...f, options: e.target.value })}
                    />
                  )}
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
                      checked={f.required}
                      onChange={e => setF({ ...f, required: e.target.checked })}
                    />{' '}
                    Required
                  </label>
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                    <Btn small variant="ghost" color={C.muted} onClick={() => setF(null)}>
                      CANCEL
                    </Btn>
                    <Btn small disabled={busy} onClick={save}>
                      {busy ? 'SAVING…' : 'SAVE COLUMN'}
                    </Btn>
                  </div>
                </div>
              ) : (
                <div>
                  <Btn
                    small
                    color={CO}
                    onClick={() => {
                      setF({ label: '', type: 'text', options: '', required: false })
                      setMsg(null)
                    }}
                  >
                    + ADD COLUMN
                  </Btn>
                </div>
              )}
              <div style={{ ...lab, marginTop: 8 }}>{`BYKONSOL COLUMNS · LOCKED (${info.mandatory.length})`}</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {info.mandatory.map(m => (
                  <span
                    key={m.key}
                    title="ByKonsol column: cannot be removed"
                    style={{
                      fontFamily: mono,
                      fontSize: 11,
                      color: C.sec,
                      border: `1px solid ${C.border}`,
                      borderRadius: 4,
                      padding: '3px 6px',
                    }}
                  >
                    🔒 {m.key}
                  </span>
                ))}
              </div>
            </div>
            <div
              style={{
                padding: '12px 20px',
                borderTop: `1px solid ${C.border}`,
                display: 'flex',
                justifyContent: 'flex-end',
              }}
            >
              <Btn variant="ghost" color={C.sec} onClick={() => setOpen(false)}>
                CLOSE
              </Btn>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
