'use client'
import { todayIso } from '@/shared/lib/format'
import { C } from '@/shared/ui/kit'

export type Opt = { code: string; name: string }

/** A Master Data partner. id is its stakeholder link, empty until the partner is first used. */
export type Party = {
  id: string
  key: string
  active: boolean
  name: string
  tax_id: string
  country_code: string
  category: string
  verified: boolean
  approval: 'approved' | 'pending' | 'rejected'
  requested_by?: string | null
  requested_at?: string | null
}

export type Line = {
  line_no: number
  item_code: string
  description_ar: string
  description_en: string
  uom: string
  qty: number
  hs_code: string
  unit_price: number
  total_price?: number
  line_key?: string
  extra?: Record<string, unknown>
}

export type Order = {
  id: string
  tenant_id: string
  stakeholder_id: string
  order_no: string
  order_date: string
  incoterm: string | null
  currency: string | null
  status: 'open' | 'awaiting_approval' | 'party_rejected' | 'cancelled'
  notes: string | null
  created_at: string
  stakeholders: { name: string; tax_id: string | null; country_code: string | null } | null
  lines: Line[]
  entry_source?: string | null
  extra?: Record<string, unknown> | null
  party_organization_id?: string | null
  /** The approval in the ERP or business system the order comes from */
  approved_on?: string | null
  approved_by?: string | null
  approval_ref?: string | null
  /** The day the goods are ready to leave; the tab 0_ORDERS of SHIPMENTS groups by it */
  ready_on?: string | null
  /** Who sends or gets the invoice, when it is not the external organization itself (./billing) */
  billing_party_id?: string | null
  billing?: { name: string; tax_id: string | null; country_code: string | null } | null
}

export const STATUS: Record<Order['status'], { label: string; color: string }> = {
  open: { label: 'OPEN', color: C.green },
  awaiting_approval: { label: 'EXTERNAL ORGANIZATION AWAITING APPROVAL', color: C.amber },
  party_rejected: { label: 'EXTERNAL ORGANIZATION REJECTED', color: C.red },
  cancelled: { label: 'CANCELLED', color: 'var(--byk-dim2)' },
}

export const CATEGORIES = [
  'VENDOR',
  'CUSTOMER',
  'BROKER',
  'FREIGHT_2PL',
  'FREIGHT_3PL',
  'PORT_AUTHORITY',
  'GOVERNMENT',
  'OTHER',
]

export const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export const qtyFmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 4 })

export const today = todayIso

export const blankLine = (n: number): Line => ({
  line_no: n,
  item_code: '',
  description_ar: '',
  description_en: '',
  uom: '',
  qty: 0,
  hs_code: '',
  unit_price: 0,
})
