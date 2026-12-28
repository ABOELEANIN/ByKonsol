'use client'
// Company-specific columns (Portal Customer columns beside ByKONSOL's locked columns)
import {
  useCallback,
  useEffect,
  useState,
  type CSSProperties,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react'
import { createClient } from '@/infra/supabase/client'
import { Btn, C, Input, Select, mono, exo, errMsg } from '@/shared/ui/kit'
import type { Db } from '@/infra/supabase/types'
import { recordOf } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { companyColumns, tableColumnRemove, tableColumnSave, tableColumns } from '../data/columns'
import { Sign } from '@/shared/ui/Sign'
import { COLUMN_SOURCES, sourceOf } from '../lib/columnSources'
import { ColumnLookup } from './ColumnLookup'

const CC_TARGETS = ['ITM', 'PRT', 'VND', 'CUS', 'LSP', 'LOC', 'PO', 'PO_LINE', 'SO', 'SO_LINE']
type CCol = {
  id?: string
  col_key: string
  label: string
  col_type: 'text' | 'number' | 'date' | 'yesno' | 'list' | 'lookup'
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
  { v: 'lookup', l: 'Lookup' },
]
const CO = '#4754E8'
type CustomCol = { id: string; label: string; type: CCol['col_type']; options?: unknown; required?: boolean }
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
          t: c.col_type === 'lookup' ? 'text' : c.col_type,
          ...(c.col_type === 'lookup' ? { look: c.id } : {}),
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

type CellProps = {
  col: CCol
  value: unknown
  onChange: (v: string) => void
  disabled?: boolean
  style?: CSSProperties
}
/** The field of an own column. over: it stands inside a table that scrolls */
export function CompanyCellInput({ over, ...p }: CellProps & { over?: boolean }) {
  const { col, value, onChange, disabled } = p
  if (col.col_type !== 'lookup' || !col.id) return <TypedCell {...p} />
  return <ColumnLookup column={col.id} label={col.label} {...{ value, onChange, disabled, over }} />
}
function TypedCell({ col, value, onChange, disabled, style }: CellProps) {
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

/** A name above its field. A lookup has buttons of its own, and a label around them would send their clicks back to the field. */
function OwnField({ lookup, children }: { lookup: boolean; children: ReactNode }) {
  const style: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6 }
  return lookup ? <div style={style}>{children}</div> : <label style={style}>{children}</label>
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
        <OwnField key={c.col_key} lookup={c.col_type === 'lookup'}>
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
        </OwnField>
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
          <span style={{ fontFamily: mono, fontSize: 11, color: CO, marginInlineEnd: 6 }}>{c.label.toUpperCase()}</span>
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
  LOC: 'LOCATIONS & SITES',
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
      {c.type === 'lookup' && (
        <span style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>
          {COLUMN_SOURCES.find(s => s.value === sourceOf(c.options))?.label}
        </span>
      )}
      <Btn small variant="ghost" color={C.sec} disabled={busy} onClick={onEdit}>
        EDIT
      </Btn>
      <Btn small variant="ghost" color={C.red} disabled={busy} onClick={onRemove}>
        REMOVE
      </Btn>
    </div>
  )
}

const lab: CSSProperties = { fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }
type ColForm = {
  id?: string
  label: string
  type: CCol['col_type']
  options: string
  source: string
  required: boolean
}
const choicesOf = (typed: string) =>
  typed
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)

/** What is kept with the column: the choices of a list, or which list a lookup uses; else what is still missing */
function optionsOf({ type, options, source }: ColForm): { options: string[] | { table: string }; wrong?: string } {
  if (type === 'lookup')
    return { options: { table: source }, wrong: source ? '' : 'Choose the list the values come from' }
  const choices = type === 'list' ? choicesOf(options) : []
  return {
    options: choices,
    wrong: type === 'list' && !choices.length ? 'Type the list choices, separated by commas' : '',
  }
}

type FormProps = { f: ColForm; setF: (f: ColForm | null) => void; busy: boolean; save: () => void }
function ColumnForm({ f, setF, busy, save }: FormProps) {
  return (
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
      {f.type === 'lookup' && (
        <>
          <Select
            aria-label="List the values come from"
            value={f.source}
            placeholder="— choose a list —"
            options={COLUMN_SOURCES}
            onChange={source => setF({ ...f, source })}
          />
          <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.5 }}>
            Records of other organizations are never offered.
          </div>
        </>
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
        <input type="checkbox" checked={f.required} onChange={e => setF({ ...f, required: e.target.checked })} />{' '}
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
  )
}
const LockedColumns = ({ columns }: { columns: ColInfo['mandatory'] }) => (
  <>
    <div style={{ ...lab, marginTop: 8 }}>{`MyLogistics COLUMNS · LOCKED (${columns.length})`}</div>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {columns.map(m => (
        <span
          key={m.key}
          title="MyLogistics column: cannot be removed"
          style={{
            fontFamily: mono,
            fontSize: 11,
            color: C.sec,
            border: `1px solid ${C.border}`,
            borderRadius: 4,
            padding: '3px 6px',
          }}
        >
          <Sign name="lock" /> {m.key}
        </span>
      ))}
    </div>
  </>
)

type Msg = { t: string; ok: boolean }
type PanelProps = {
  supabase: Db
  target: string
  info: ColInfo
  f: ColForm | null
  setF: Dispatch<SetStateAction<ColForm | null>>
  msg: Msg | null
  setMsg: (m: Msg | null) => void
  reload: () => Promise<void>
}
/** The columns of the organization, to add, change and remove, above the locked ones */
function OwnColumns({ supabase, target, info, f, setF, msg, setMsg, reload }: PanelProps) {
  const [busy, setBusy] = useState(false)
  async function save() {
    if (!f) return
    if (!f.label.trim()) {
      setMsg({ t: 'Give the column a name', ok: false })
      return
    }
    const { options, wrong } = optionsOf(f)
    if (wrong) {
      setMsg({ t: wrong, ok: false })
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
    await reload()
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
    await reload()
  }

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
      {msg && <div style={{ fontFamily: exo, fontSize: 13, color: msg.ok ? C.green : C.red }}>{msg.t}</div>}
      <div style={lab}>{`YOUR COLUMNS (${info.custom.length})`}</div>
      {info.custom.length === 0 && <div style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>None yet.</div>}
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
              options: Array.isArray(c.options) ? c.options.join(', ') : '',
              source: sourceOf(c.options),
              required: !!c.required,
            })
          }
        />
      ))}
      {f ? (
        <ColumnForm {...{ f, setF, busy, save }} />
      ) : (
        <div>
          <Btn
            small
            color={CO}
            onClick={() => {
              setF({ label: '', type: 'text', options: '', source: '', required: false })
              setMsg(null)
            }}
          >
            + ADD COLUMN
          </Btn>
        </div>
      )}
      <LockedColumns columns={info.mandatory} />
    </div>
  )
}

/** "+ COLUMNS" button and panel: ByKONSOL columns are locked; the company adds, edits and removes its own. */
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
  const [f, setF] = useState<ColForm | null>(null)
  const [msg, setMsg] = useState<Msg | null>(null)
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

  const reload = async () => {
    await load()
    onChanged?.()
  }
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
              borderInlineStart: `1px solid ${C.border}`,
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
                MyLogistics columns are locked and cannot be removed. Columns you add here are seen only by your
                organization.
              </div>
            </div>
            <OwnColumns {...{ supabase, target, info, f, setF, msg, setMsg }} reload={reload} />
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
