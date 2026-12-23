'use client'
import { todayIso } from '@/shared/lib/format'
import { searchCustodyList } from '../../data/customs'
import { useEffect, useState } from 'react'
import { C, Input, exo } from '@/shared/ui/kit'
import type { Db } from '@/infra/supabase/types'
import { rowsOf } from '@/shared/lib/answers'

/** A number the database sends as a number, or a form keeps as typed text. */
export type Num = number | string | null

/**
 * One record of the custody screens, as the public.fn_cmp_* functions return it in JSON: a lot, site,
 * scheme, rule, release, declaration, line, alert, consumption or allocation. Each kind fills only its own
 * fields, so every field is optional; the names are checked, which a loose row could not do.
 */
export type Row = {
  id?: number | string
  /** set on a site the user is adding, not saved yet */
  _new?: boolean
  kind?: string | null
  item_code?: string
  lot_no?: string
  site_code?: string
  scheme_code?: string
  description?: string | null
  names?: Record<string, string> | null
  name?: string
  name_en?: string | null
  name_ar?: string | null
  uom?: string | null
  base_uom?: string | null
  country_code?: string | null
  has_recipe?: boolean | null
  partner_uid?: string | null
  partner_name?: string | null
  customs_regime?: string
  regime?: string | null
  effective_from?: string | null
  effective_to?: string | null
  origin_country?: string | null
  origin_basis?: string | null
  origin_document_ref?: string | null
  consignment_ref?: string | null
  declaration_ref?: string | null
  declaration_id?: number | string
  declaration_no?: string | null
  customs_release_date?: string | null
  received_on?: string | null
  released_on?: string | null
  released_at?: string | null
  as_of?: string | null
  deadline?: string | null
  days_left?: number | null
  level?: string
  qty?: Num
  max?: Num
  quantity?: Num
  balance_qty?: Num
  consumed_qty?: Num
  received_qty?: Num
  released_qty?: Num
  export_written_off_qty?: Num
  written_off_qty?: Num
  gross_qty?: Num
  net_qty?: Num
  qty_kg?: Num
  qty_not_in_custody?: Num
  pct?: Num
  actual_pct?: Num
  loss_pct?: Num
  threshold?: Num
  value?: Num
  ex_works?: Num
  reason?: string
  note?: string | null
  reference?: string | null
  confirmed_ref?: string | null
  release_id?: number
  consumption_id?: number | string
  determination_id?: number | string
  approval_id?: number | string | null
  recipe_id?: number | string | null
  recipe_version?: number | string | null
  reverses_id?: number | null
  reversed?: boolean | null
  committed?: boolean | null
  received?: boolean | null
  passed?: boolean | null
  provisional?: boolean | null
  qualifies?: boolean | null
  leaf?: boolean | null
  depth?: number
  line_id?: number | string
  line_no?: number | string
  line_role?: string | null
  /** a rule's treatment code, or a line's quantities per treatment */
  treatment?: string | Record<string, Num> | null
  preference?: string | null
  status?: string | null
  source?: string | null
  subject?: string
  loss_class?: string
  measure?: string | null
  rule_code?: string | null
  rule_set?: string | null
  group_code?: string | null
  hs_prefix?: string | null
  hs_code?: string | null
  output_item?: string | null
  output_lot?: string | null
  scheme_codes?: string[] | null
  error?: string | null
  label?: string
  lines?: Row[]
  losses?: Row[]
  used_by?: Row[]
  rules?: Row[]
  lots?: number
  content?: Row[]
  allocations?: Row[]
  not_in_custody?: Row[]
  results?: Row[]
  schemes?: Row[]
  totals_by_item?: Record<string, Row>
}

/** The custody page data (public.fn_cmp_home, fn_cmp_icd_home). */
export type Home = {
  can_edit?: boolean
  schemes?: Row[]
  sites?: Row[]
  custody?: Row[]
  alerts?: Row[]
  loss_rules?: Row[]
  releases?: Row[]
  consumptions?: Row[]
  icds?: Row[]
}

/** The export consumption form. */
export type ExForm = {
  item_code: string
  qty: string
  as_of: string
  schemes: string[]
  choices: string
  batch_qty: string
  output_lot: string
  pick: string
}

type Opt = { value: string; label: string }

export type Tab = 'CUS' | 'ICD' | 'LOSS' | 'EXP' | 'ORG'

export const REGIMES: Opt[] = [
  { value: 'TEMPORARY_ADMISSION', label: 'TEMPORARY ADMISSION' },
  { value: 'DRAWBACK', label: 'DRAWBACK' },
  { value: 'FREE_ZONE', label: 'FREE ZONE' },
  { value: 'ECONOMIC_ZONE', label: 'ECONOMIC ZONE' },
  { value: 'BONDED', label: 'BONDED' },
  { value: 'QIZ', label: 'QIZ' },
  { value: 'DOMESTIC', label: 'DOMESTIC' },
]

export const BASIS: Opt[] = [
  { value: 'CERTIFICATE', label: 'CERTIFICATE OF ORIGIN' },
  { value: 'SUPPLIER_DECLARATION', label: 'SUPPLIER DECLARATION' },
  { value: 'UNKNOWN', label: 'UNKNOWN' },
]

export const REASONS: Opt[] = [
  { value: 'LOCAL_USE_DUTY_PAID', label: 'LOCAL USE, DUTY PAID' },
  { value: 'DESTROYED', label: 'DESTROYED UNDER CUSTOMS SUPERVISION' },
  { value: 'RE_EXPORTED_AS_IS', label: 'RE-EXPORTED AS IS' },
  { value: 'OTHER', label: 'OTHER' },
]

export const SUBJECTS = ['EVAPORATE', 'NON_SALEABLE', 'REUSABLE', 'SALEABLE', 'SCRAP', 'BY_PRODUCT', 'CO_PRODUCT']

export const SUBJECT_LABEL: Record<string, string> = {
  EVAPORATE: 'EVAPORATION LOSS',
  NON_SALEABLE: 'NON-SALEABLE LOSS',
  REUSABLE: 'REUSABLE LOSS',
  SALEABLE: 'SALEABLE LOSS',
  SCRAP: 'SCRAP LINE',
  BY_PRODUCT: 'BY-PRODUCT LINE',
  CO_PRODUCT: 'CO-PRODUCT LINE',
}

export const TREATMENTS: Opt[] = [
  { value: 'WRITE_OFF', label: 'WRITE OFF' },
  { value: 'DUTY_PAYABLE', label: 'DUTY PAYABLE' },
  { value: 'DEDUCT', label: 'DEDUCT' },
  { value: 'IGNORE', label: 'IGNORE' },
]

export const TR_LABEL: Record<string, string> = {
  CONSUMED: 'CONSUMED',
  WRITE_OFF: 'WRITE OFF',
  DUTY_PAYABLE: 'DUTY PAYABLE',
  DEDUCT: 'DEDUCT',
  IGNORE: 'IGNORE',
  UNSET: 'NOT SET',
}

export const TR_COLOR: Record<string, string> = {
  CONSUMED: '#38BDF8',
  WRITE_OFF: '#22C55E',
  DUTY_PAYABLE: '#EF4444',
  DEDUCT: '#FBBF24',
  IGNORE: '#94A3B8',
  UNSET: '#A855F7',
}

export const LEVEL_COLOR: Record<string, string> = { OVERDUE: '#EF4444', URGENT: '#F97316', SOON: '#FBBF24' }

export const LEVEL_LABEL: Record<string, string> = {
  OVERDUE: 'OVERDUE',
  URGENT: 'DUE IN 30 DAYS',
  SOON: 'DUE IN 60 DAYS',
}

export const qty = (n: unknown) =>
  n === null || n === undefined || n === ''
    ? ''
    : (Number(n) || 0).toLocaleString(undefined, { maximumFractionDigits: 3 })

export const dt = (s: unknown) => (s ? String(s).slice(0, 10) : '')

/** The treatment code of a loss rule ('' when none). */
export const ruleTr = (r?: Row) => (typeof r?.treatment === 'string' ? r.treatment : '')

export const today = todayIso

export const regimeLabel = (v?: string | null) => REGIMES.find(r => r.value === v)?.label || v || ''

export const DECL_REGIME: Record<string, string> = {
  HOME_USE: 'DUTY PAID',
  TEMP_ADMISSION: 'TEMPORARY ADMISSION',
  FREE_ZONE: 'FREE ZONE',
  DRAWBACK: 'DRAWBACK',
  QIZ: 'QIZ',
  TRANSIT: 'TRANSIT',
  RE_EXPORT: 'RE-EXPORT',
  EXPORT: 'EXPORT',
}

export function pickMap(t: string) {
  const m: Record<string, string[]> = {}
  for (const part of String(t || '').split(';')) {
    const [k, ...v] = part.split('=')
    if (k && k.trim() && v.length)
      m[k.trim().toUpperCase()] = v
        .join('=')
        .split(/[,\s]+/)
        .map(x => x.trim().toUpperCase())
        .filter(Boolean)
  }
  return Object.keys(m).length ? m : null
}

export function nameOf(row: Row | null | undefined) {
  if (typeof document === 'undefined') return row?.description || ''
  const lang = (document.documentElement.lang || 'en').toLowerCase()
  const n: Record<string, string> = row?.names || {}
  return n[lang] || n[lang.split('-')[0]] || (lang.startsWith('zh') ? n['zh-CN'] : '') || row?.description || ''
}

/** One search hit: an item or a partner. */
type Hit = {
  item_code: string
  name: string
  base_uom?: string | null
  country_code?: string | null
  has_recipe?: boolean | null
  partner_uid?: string
}

export function Search({
  rpc,
  supabase,
  value,
  onPick,
  onType,
  placeholder,
  render,
  keyOf,
  disabled,
}: {
  rpc: string
  supabase: Db
  value: string
  onPick: (h: Hit) => void
  /** Called when the text no longer is what was picked */
  onType?: () => void
  placeholder?: string
  render: (h: Hit) => string
  keyOf: (h: Hit) => string
  disabled?: boolean
}) {
  const [q, setQ] = useState(value || '')
  const [hits, setHits] = useState<Hit[]>([])
  const [show, setShow] = useState(false)
  useEffect(() => {
    setQ(value || '')
  }, [value])
  useEffect(() => {
    if (!show || q.trim().length < 2) {
      setHits([])
      return
    }
    const t = setTimeout(async () => {
      const { data } = await searchCustodyList(supabase, rpc, q.trim())
      setHits(rowsOf<Hit>(data))
    }, 250)
    return () => clearTimeout(t)
  }, [q, show, supabase, rpc])
  return (
    <div style={{ position: 'relative' }}>
      <Input
        value={q}
        placeholder={placeholder}
        onChange={e => {
          setQ(e.target.value)
          setShow(true)
          onType?.()
        }}
        onFocus={() => setShow(true)}
        onBlur={() => setTimeout(() => setShow(false), 200)}
        style={disabled ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
      />
      {show && hits.length > 0 && (
        <div
          style={{
            position: 'absolute',
            zIndex: 30,
            left: 0,
            right: 0,
            top: '100%',
            marginTop: 2,
            background: C.bg,
            border: `1px solid ${C.border}`,
            borderRadius: 6,
            maxHeight: 260,
            overflowY: 'auto',
          }}
        >
          {hits.map(h => (
            <div
              key={keyOf(h)}
              onMouseDown={() => {
                onPick(h)
                setQ(keyOf(h))
                setShow(false)
              }}
              style={{
                padding: '6px 10px',
                cursor: 'pointer',
                fontFamily: exo,
                fontSize: 12,
                color: C.text,
                borderBottom: `1px solid ${C.border}`,
              }}
            >
              {render(h)}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
