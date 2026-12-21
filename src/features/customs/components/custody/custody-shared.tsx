'use client'
import { callRpc } from '../../data/customs'
import { useEffect, useState } from 'react'
import { C, Input, exo } from '@/shared/ui/kit'

export type Any = any

export type Opt = { value: string; label: string }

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

export const qty = (n: Any) =>
  n === null || n === undefined || n === ''
    ? ''
    : (Number(n) || 0).toLocaleString(undefined, { maximumFractionDigits: 3 })

export const dt = (s: Any) => (s ? String(s).slice(0, 10) : '')

export const today = () => new Date().toISOString().slice(0, 10)

export const regimeLabel = (v: string) => REGIMES.find(r => r.value === v)?.label || v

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

export function nameOf(row: Any) {
  if (typeof document === 'undefined') return row?.description || ''
  const lang = (document.documentElement.lang || 'en').toLowerCase()
  const n = row?.names || {}
  return n[lang] || n[lang.split('-')[0]] || (lang.startsWith('zh') ? n['zh-CN'] : '') || row?.description || ''
}

export function Search({
  rpc,
  supabase,
  value,
  onPick,
  placeholder,
  render,
  keyOf,
  disabled,
}: {
  rpc: string
  supabase: Any
  value: string
  onPick: (h: Any) => void
  placeholder?: string
  render: (h: Any) => string
  keyOf: (h: Any) => string
  disabled?: boolean
}) {
  const [q, setQ] = useState(value || '')
  const [hits, setHits] = useState<Any[]>([])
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
      const { data } = await callRpc(supabase, rpc, { p_tenant: null, p_q: q.trim(), p_limit: 15 })
      setHits(Array.isArray(data) ? data : [])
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
