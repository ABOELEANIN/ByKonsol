// Item setup: shared types, lists and small building blocks used by every tab.
import { callRpc } from '../../data/items'
import { useEffect, useState, type ReactNode } from 'react'
import { C, Panel, mono } from '@/shared/ui/kit'
import type { Db } from '@/infra/supabase/types'

export type Any = Record<string, any>
export type Tab = 'details' | 'categories' | 'prices' | 'stock' | 'variants' | 'routings' | 'tax'
export const s = (v: unknown) => (v === null || v === undefined ? '' : String(v))
export const lab = { fontFamily: mono, fontSize: 11, color: C.faint, letterSpacing: '0.04em' } as const
export const fmt = (v: unknown) => {
  const n = Number(v)
  return v !== null && v !== '' && isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: 4 }) : s(v)
}
export const codeOf = (v: string, max = 40) =>
  v
    .toUpperCase()
    .replace(/[^A-Z0-9._/-]/g, '')
    .slice(0, max)
export const BILLING = [
  'FIXED',
  'HOUR',
  'DAY',
  'WEEK',
  'MONTH',
  'PER_SHIPMENT',
  'PER_KM',
  'PER_KG',
  'PER_CBM',
  'PER_CONTAINER',
  'PER_UNIT',
  'PERCENT',
]
export const BILLING_LABEL: Record<string, string> = {
  FIXED: 'Fixed price',
  HOUR: 'Per hour',
  DAY: 'Per day',
  WEEK: 'Per week',
  MONTH: 'Per month',
  PER_SHIPMENT: 'Per shipment',
  PER_KM: 'Per km',
  PER_KG: 'Per kg',
  PER_CBM: 'Per m³',
  PER_CONTAINER: 'Per container',
  PER_UNIT: 'Per unit',
  PERCENT: 'Percent of value',
}
export const DUR_UNITS = ['MINUTE', 'HOUR', 'DAY', 'WEEK', 'MONTH']
export const PERIODS = ['WEEK', 'MONTH', 'QUARTER', 'HALF_YEAR', 'YEAR']
export const DG_CLASSES = [
  '1',
  '1.1',
  '1.2',
  '1.3',
  '1.4',
  '1.5',
  '1.6',
  '2.1',
  '2.2',
  '2.3',
  '3',
  '4.1',
  '4.2',
  '4.3',
  '5.1',
  '5.2',
  '6.1',
  '6.2',
  '7',
  '8',
  '9',
]
export const MOVE_TYPES = [
  'OPENING',
  'RECEIPT',
  'ISSUE',
  'TRANSFER',
  'ADJUST',
  'PRODUCE',
  'CONSUME',
  'RETURN_IN',
  'RETURN_OUT',
  'SCRAP',
]
export const MOVE_LABEL: Record<string, string> = {
  OPENING: 'Opening balance',
  RECEIPT: 'Receipt',
  ISSUE: 'Issue',
  TRANSFER: 'Transfer to another site',
  ADJUST: 'Adjustment (+ or −)',
  PRODUCE: 'Produced',
  CONSUME: 'Consumed in production',
  RETURN_IN: 'Customer return',
  RETURN_OUT: 'Return to supplier',
  SCRAP: 'Scrap',
}
export const FILE_KINDS = ['PHOTO', 'DATASHEET', 'MSDS', 'CERTIFICATE', 'DRAWING', 'MANUAL', 'OTHER']
export const AXIS_KINDS = ['SIZE', 'COLOUR', 'LENGTH', 'WIDTH', 'FIT', 'OTHER']
export const opt = (xs: string[], lbl?: Record<string, string>) => xs.map(x => ({ value: x, label: lbl?.[x] || x }))
export const inp = {
  fontFamily: mono,
  fontSize: 13,
  width: '100%',
  padding: '7px 9px',
  borderRadius: 6,
  border: `1px solid ${C.border}`,
  background: 'transparent',
  color: C.text,
  outline: 'none',
} as const
export const grid = (cols: number) =>
  ({ display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: 12 }) as const

export function Section({
  title,
  sub,
  right,
  children,
}: {
  title: string
  sub?: string
  right?: ReactNode
  children: ReactNode
}) {
  return (
    <Panel>
      <div
        style={{
          padding: '10px 16px',
          borderBottom: `1px solid ${C.border}`,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <span style={{ fontFamily: mono, fontSize: 12, color: C.text, letterSpacing: '0.05em' }}>{title}</span>
        {sub && <span style={lab}>{sub}</span>}
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>{right}</span>
      </div>
      <div style={{ padding: 16 }}>{children}</div>
    </Panel>
  )
}

export function Check({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string
  checked: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
}) {
  return (
    <label
      style={{ ...lab, display: 'inline-flex', gap: 6, alignItems: 'center', cursor: disabled ? 'default' : 'pointer' }}
    >
      <input type="checkbox" checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} />
      {label}
    </label>
  )
}

export function Search({
  rpc,
  supabase,
  tenant,
  value,
  onPick,
  disabled,
  placeholder,
  render,
  keyOf,
}: {
  rpc: string
  supabase: Db
  tenant: string | null
  value: string
  onPick: (h: Any) => void
  disabled?: boolean
  placeholder?: string
  render: (h: Any) => any
  keyOf: (h: Any) => string
}) {
  const [q, setQ] = useState(value)
  const [hits, setHits] = useState<Any[]>([])
  const [show, setShow] = useState(false)
  useEffect(() => {
    setQ(value)
  }, [value])
  useEffect(() => {
    if (!show) {
      setHits([])
      return
    }
    const t = setTimeout(async () => {
      const { data } = await callRpc(supabase, rpc, { p_tenant: tenant, p_q: q.trim() || null, p_limit: 15 })
      setHits((data || []) as Any[])
    }, 250)
    return () => clearTimeout(t)
  }, [q, show, supabase, tenant, rpc])
  return (
    <div style={{ position: 'relative' }}>
      <input
        value={q}
        disabled={disabled}
        onChange={e => {
          setQ(e.target.value)
          setShow(true)
        }}
        onFocus={() => setShow(true)}
        onBlur={() => setTimeout(() => setShow(false), 200)}
        placeholder={placeholder || 'Code or words…'}
        style={inp}
      />
      {show && hits.length > 0 && (
        <div
          style={{
            position: 'absolute',
            zIndex: 40,
            top: '100%',
            left: 0,
            minWidth: 380,
            maxHeight: 280,
            overflow: 'auto',
            background: C.surface,
            border: `1px solid ${C.border}`,
            borderRadius: 6,
            boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
          }}
        >
          {hits.map(h => (
            <div
              key={keyOf(h)}
              onMouseDown={() => {
                onPick(h)
                setShow(false)
              }}
              style={{
                padding: '6px 10px',
                cursor: 'pointer',
                borderBottom: `1px solid ${C.border}`,
                display: 'flex',
                gap: 8,
                alignItems: 'center',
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

export type P = {
  meta: Any
  supabase: Db
  tenant: string | null
  flash: (m: string, ok?: boolean) => void
  reloadMeta: () => void
}
