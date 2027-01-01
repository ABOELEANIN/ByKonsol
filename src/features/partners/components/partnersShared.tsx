'use client'

import { C, mono } from '@/shared/ui/kit'

export type ListRow = {
  id: string
  partner_code: string
  name: string
  legal_name: string
  legal_name_local: string | null
  country_code: string | null
  org_type: string | null
  is_active: boolean
  approval_status: string
  roles: string[]
  /** What it is within its organization type (md.pct) */
  categories?: string[]
  sites: number
  contacts: number
  is_tenant: boolean
  connection: string | null
}

export type Counts = {
  total: number
  roles: Record<string, number>
  /** How many of each organization type (core.org_type); NONE = no type yet */
  types?: Record<string, number>
  /** How many of each category of the organization types; NONE = no category yet */
  categories?: Record<string, number>
  countries: { code: string | null; name: string | null; n: number }[]
  pending: number
  review: number | null
}

export type RoleType = { code: string; name: string; portal_only: boolean }

export type Detail = {
  relationship: {
    id: string
    tenant_id: string
    partner_code: string
    alias: string | null
    approval_status: string
    is_active: boolean
    custom_fields: Record<string, unknown>
  }
  org: {
    id: string
    name: string
    legal_name_local: string | null
    country_code: string | null
    org_type: string | null
    verification: string
    is_tenant: boolean
    parent: string | null
  }
  identifiers: { id: string; type: string; country: string; value: string }[]
  roles: {
    id: string
    role_type: string
    valid_from: string
    valid_to: string | null
    is_active: boolean
    details: Record<string, unknown>
    terms: {
      id: string
      currency: string | null
      incoterm: string | null
      payment_terms: string | null
      valid_from: string
    }[]
  }[]
  sites: {
    id: string
    name: string
    site_type: string | null
    city: string | null
    country_code: string | null
    address: string | null
    /** UNL:<UN/LOCODE> or LOC:<organization>:<location code>; empty: none chosen yet */
    place: string | null
    place_name: string | null
    is_hq: boolean
    is_active: boolean
  }[]
  contacts: {
    id: string
    full_name: string
    department: string | null
    job_title: string | null
    is_main: boolean
    site_id: string | null
    phones: string[]
    emails: string[]
  }[]
  connection: { id: string; status: string } | null
  can_edit: boolean
  can_edit_org: boolean
}

export const ROLE_COLOR: Record<string, string> = {
  VND: C.orange,
  CUS: C.green,
  LSP: C.blue,
  BNK: C.purple,
  GOV: C.indigo,
  NGO: C.amber,
  EMB: C.red,
  BRK: C.amber,
  INS: C.indigo,
  WHS: C.blue,
}

export const ROLE_LABEL: Record<string, string> = {
  VND: 'Vendor',
  CUS: 'Customer',
  LSP: 'Logistics provider',
  BNK: 'Bank',
  GOV: 'Government',
  NGO: 'NGO',
  EMB: 'Embassy',
  BRK: 'Customs broker',
  INS: 'Insurer',
  WHS: 'Warehouse operator',
}

/** One sign of the area for each company, so one external organization for each tax ID (docs/adr/0106) */
export const LSP_NOTE =
  'A logistics service provider shows (LSP) behind its name. When it has companies in several areas, each has its own tax ID and is added as its own external organization; if they have the same name, write the area in the name, for example (Free Zone).'

export const PAGE = 100

/** Said where external organizations are only uploaded */
export const SOURCE_ONLY =
  'External organizations are read from a source only. Adding and editing by hand is switched off in Settings.'

export const meta: React.CSSProperties = { fontFamily: mono, fontSize: 12, color: C.faint }

export const select: React.CSSProperties = {
  background: C.bg,
  color: C.text,
  border: `1px solid ${C.border}`,
  borderRadius: 6,
  padding: '7px 10px',
  fontSize: 13,
}

export function Chip({
  on,
  onClick,
  color,
  children,
}: {
  on: boolean
  onClick: () => void
  color: string
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      style={{
        background: on ? `${color}22` : 'transparent',
        color: on ? color : C.sec,
        border: `1px solid ${on ? color : C.border}`,
        borderRadius: 999,
        padding: '4px 12px',
        fontSize: 12,
        cursor: 'pointer',
      }}
    >
      {children}
    </button>
  )
}

export function Section({
  title,
  note,
  right,
  children,
}: {
  title: string
  note?: string
  right?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section style={{ marginBottom: 22 }}>
      <div
        style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}
      >
        <h3 style={{ margin: 0, fontSize: 14, fontWeight: 600, color: C.text }}>{title}</h3>
        {right}
      </div>
      {note && <div style={{ fontSize: 12, color: C.faint, marginBottom: 8, lineHeight: 1.5 }}>{note}</div>}
      {children}
    </section>
  )
}

export const line: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'flex-start',
  gap: 10,
  padding: '8px 0',
  borderBottom: `1px solid ${C.border}`,
}
