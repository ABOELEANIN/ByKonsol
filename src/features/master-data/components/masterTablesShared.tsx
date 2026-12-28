'use client'

import type { Json } from '@/infra/supabase/database.types'
import { exo } from '@/shared/ui/kit'
import { pictureSrc } from '../lib/picture'

// ─── Types ──────────────────────────────────────────────────────────────────
export type ColType = 'text' | 'number' | 'date' | 'yesno' | 'list' | 'image'

export interface Col {
  n: string
  t: ColType
  ref?: string
  list?: string[]
  req?: boolean
  cx?: boolean
  label?: string
  /** An own column of the type Lookup: its id */
  look?: string
}

export interface Tbl {
  id: string
  code: string
  title: string
  grp: string
  kind: string
  descr: string | null
  /** The international standard the codes follow, its edition, and the day the list was compared with it */
  standard?: string | null
  edition?: string | null
  standard_checked?: string | null
  cols: Col[]
  key_cols: string[]
  scope: 'portal' | 'company'
  tenant_id: string | null
  position: number
  source: string
  access: Access
}

export type Level = 'F' | 'R' | 'O' | 'RO' | 'A' | 'N'

export interface Access {
  lm: Level
  int: Level
  ext: Level
}

/** One row's values (md rows keep their columns as JSON). */
export type RowData = Record<string, Json | undefined>
/** The row open in the drawer: its values, owner and who it is shared with. */
export type EditRow = { row: Row | null; data: RowData; tenant: string; at?: string[]; ad?: string[] }

export interface Row {
  tenant_id: string
  row_key: string
  data: RowData
  updated_at: string
  assigned_tenants: string[]
  assigned_departments: string[]
}

export interface Me {
  tenant_id: string
  organization_name: string
  role: string | null
  isSuperAdmin: boolean
  isPlatformAdmin: boolean
}

export const PLATFORM = 'a1000000-0000-0000-0000-000000000001'

export const PAGE = 100

export const TYPE_LABEL: Record<ColType, string> = {
  text: 'Text',
  number: 'Number',
  date: 'Date',
  yesno: 'Yes / No',
  list: 'List',
  image: 'Picture',
}

const GROUP_COLOR: Record<string, string> = {
  General: '#FBBF24',
  Trade: '#129AF1',
  Transport: '#22C55E',
  Organization: '#8844F5',
  'External organizations': '#F97316',
  Sites: '#60A5FA',
  Material: '#34D399',
  Finance: '#FB7185',
  Budget: '#C084FC',
  Transactions: '#94A3B8',
  Custom: '#4754E8',
}

export const gc = (g: string) => GROUP_COLOR[g] || '#4754E8'

// Section 6 of the Portal brief — access levels
export const LEVELS: { v: Level; label: string; color: string }[] = [
  { v: 'R', label: 'Read', color: '#94A3B8' },
  { v: 'O', label: 'Own organization (full)', color: '#22C55E' },
  { v: 'RO', label: 'Read own organization', color: '#60A5FA' },
  { v: 'A', label: 'Assigned records only', color: '#FBBF24' },
  { v: 'N', label: 'None', color: '#EF4444' },
]

export const LV_SHORT: Record<string, string> = {
  F: 'FULL',
  R: 'READ',
  O: 'OWN CO.',
  RO: 'READ OWN',
  A: 'ASSIGNED',
  N: 'NONE',
}

export const LV_COLOR: Record<string, string> = {
  F: '#8844F5',
  R: '#94A3B8',
  O: '#22C55E',
  RO: '#60A5FA',
  A: '#FBBF24',
  N: '#EF4444',
}

export const ROLE_COLS: { k: keyof Access; label: string }[] = [
  { k: 'lm', label: 'Logistics Manager' },
  { k: 'int', label: 'Portal Customer Internal User' },
  { k: 'ext', label: 'External User' },
]

export const isCompanyAccess = (a: Access) => Object.values(a || {}).some(v => v === 'O' || v === 'RO' || v === 'A')

export const blank = (v: unknown) => v === null || v === undefined || v === ''

/** Size on screen of a picture kept as /flags/<pixels>/<code>.png; other pictures get the medium size. */
const PICTURE_PX: Record<string, number> = { '32': 20, '96': 32, '256': 56 }

export function Picture({ src, alt }: { src: unknown; alt: string }) {
  const url = pictureSrc(src)
  if (!url) return <>{blank(src) ? '' : String(src)}</>
  const px = PICTURE_PX[url.match(/^\/flags\/(\d+)\//)?.[1] ?? ''] ?? 32
  return (
    <img
      src={url}
      alt={alt}
      width={px}
      height={px}
      loading="lazy"
      style={{ display: 'block', objectFit: 'contain', borderRadius: 3 }}
    />
  )
}

export const keyOf = (t: Tbl, d: RowData) => {
  const k = (t.key_cols.length ? t.key_cols : [t.cols[0]?.n]).filter(Boolean)
  return k.map(c => String(d[c] ?? '').trim()).join('|')
}

// SheetJS is only needed for imports: load it on demand from the CDN
/** The part of SheetJS (window.XLSX) the import uses. */
type SheetJS = {
  read(data: ArrayBuffer, o: { type: 'array' }): { SheetNames: string[]; Sheets: Record<string, unknown> }
  utils: { sheet_to_json(sheet: unknown, o: { header: 1; defval: string; raw?: boolean }): Cell[][] }
}
/** One cell of an imported sheet. */
export type Cell = string | number | boolean | null
const xlsxOf = () => (window as Window & { XLSX?: SheetJS }).XLSX
let xlsxPromise: Promise<SheetJS> | null = null

export function loadXLSX(): Promise<SheetJS> {
  const ready = xlsxOf()
  if (ready) return Promise.resolve(ready)
  if (!xlsxPromise)
    xlsxPromise = new Promise((ok, bad) => {
      const s = document.createElement('script')
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'
      // the browser refuses the file when it is not exactly this version
      s.integrity = 'sha512-r22gChDnGvBylk90+2e/ycr3RVrDi8DIOkIGNhJlKfuyQM4tIRAI062MaV8sfjQKYVGjOBaZBOA87z+IhZE9DA=='
      s.crossOrigin = 'anonymous'
      // the next import asks for it again
      const failed = () => {
        xlsxPromise = null
        s.remove()
        bad(new Error('Could not load the Excel reader'))
      }
      s.onload = () => {
        const x = xlsxOf()
        if (x) ok(x)
        else failed()
      }
      s.onerror = failed
      document.head.appendChild(s)
    })
  return xlsxPromise
}

export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        fontFamily: exo,
        fontSize: 13,
        padding: '4px 10px',
        borderRadius: 999,
        cursor: 'pointer',
        border: `1px solid ${on ? '#FBBF24' : 'var(--byk-border)'}`,
        background: on ? 'rgba(251,191,36,0.12)' : 'transparent',
        color: on ? '#FBBF24' : 'var(--byk-sub)',
      }}
    >
      {on ? '✓ ' : ''}
      {children}
    </button>
  )
}

export const miniBtn: React.CSSProperties = {
  background: 'transparent',
  border: `1px solid var(--byk-border)`,
  borderRadius: 4,
  color: 'var(--byk-sub)',
  cursor: 'pointer',
  width: 22,
  height: 22,
  fontSize: 13,
  padding: 0,
}
