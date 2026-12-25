'use client'

import type { CSSProperties } from 'react'
import { C, exo } from '@/shared/ui/kit'

export const GOLD = '#EAB308'

export type Co = {
  id: string
  name: string
  managers: string | null
  i_am_lm?: boolean
  partners: number
  items: number
  purchase_orders: number
  sales_orders: number
  shipments: number
  shipments_open: number
  in_transit: number
}

export type Dir = {
  user_id: string
  full_name: string
  username: string | null
  home_id: string
  home: string
  companies: { id: string; name: string; is_lm?: boolean }[]
}

export type Person = {
  id: string
  full_name: string
  username: string | null
  portal_role: string | null
  is_active: boolean
}

export const selS: CSSProperties = {
  background: C.bg,
  color: C.text,
  border: `1px solid ${C.border}`,
  borderRadius: 6,
  padding: '6px 10px',
  fontFamily: exo,
  fontSize: 13,
}

export const lab: CSSProperties = {
  fontFamily: "'Poppins',sans-serif",
  fontSize: 11,
  letterSpacing: '0.08em',
  color: C.sec,
  textTransform: 'uppercase',
}

export const card: CSSProperties = {
  background: C.surface,
  border: `1px solid ${C.border}`,
  borderRadius: 10,
  padding: 16,
}

export const th: CSSProperties = {
  ...lab,
  textAlign: 'start',
  padding: '8px 10px',
  borderBottom: `1px solid ${C.border}`,
  whiteSpace: 'nowrap',
}

export const td: CSSProperties = {
  fontFamily: exo,
  fontSize: 13,
  color: C.text,
  padding: '7px 10px',
  borderBottom: `1px solid ${C.border}`,
  verticalAlign: 'top',
}

export const TABS = [
  'OVERVIEW',
  'EXTERNAL ORGANIZATIONS',
  'GOODS & SERVICES',
  'LOCATIONS & SITES',
  'PURCHASE ORDERS',
  'SALES ORDERS',
  'SHIPMENTS',
] as const

export type Tab = (typeof TABS)[number]
