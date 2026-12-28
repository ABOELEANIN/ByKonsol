'use client'

import { useState, useCallback, useEffect, type CSSProperties } from 'react'
import { createClient } from '@/infra/supabase/client'
import { actAsCurrent } from '../data/access'
import { mono, C } from '@/shared/ui/kit'

export type ActAsState = {
  manager_customer_id?: string | null
  manager_customer_name?: string | null
  manager_names?: string | null
  types: string[]
  active: boolean
  as_admin?: boolean
  platform?: boolean
  customer_id?: string | null
  customer_name?: string | null
  organization_id?: string | null
  party_type?: string | null
  name?: string | null
  prt_code?: string | null
  started_at?: string | null
  /** May act as an internal user of the company */
  internal_ok?: boolean
  /** The internal user being acted as */
  internal_user_id?: string | null
  /** As an external organization chosen as Logistics Manager: STOP goes back to the manager */
  back_to_manager?: boolean
  /** The Portal Super Admin: may act as Portal Admin */
  admin_ok?: boolean
  /** Acts as Portal Admin now */
  admin_active?: boolean
  /** May act as a partner's External Admin */
  ext_ok?: boolean
  internal_user_name?: string | null
  internal_company_name?: string | null
  internal_departments?: string | null
}

export const ACT_TYPE: Record<string, string> = { CUS: 'Customer', VND: 'Vendor', LSP: 'Logistics Provider' }

export const ACT_COLOR = '#F59E0B'

export const ACT_SEARCH: Record<string, string> = {
  INT: 'Search name, username or department',
  CUS: 'Search customer name or code',
  VND: 'Search vendor name or code',
  LSP: 'Search logistics provider name or code',
}

export const ACT_NONE: Record<string, string> = {
  CUS: 'No customers found.',
  VND: 'No vendors found.',
  LSP: 'No logistics service providers found.',
}

export const ACT_PORTAL: Record<string, string> = {
  CUS: 'CUSTOMER PORTAL',
  VND: 'VENDOR PORTAL',
  LSP: 'LOGISTICS PROVIDER PORTAL',
}

export const ACT_EVENT = 'bykonsol-act-as'

export const ACT_OPEN = 'bykonsol-act-as-open'

export function useActAs(): [ActAsState | null, () => void] {
  const [supabase] = useState(() => createClient())
  const [st, setSt] = useState<ActAsState | null>(null)
  const load = useCallback(() => {
    actAsCurrent(supabase).then(({ data, error }) => {
      if (!error && data) setSt(data as ActAsState)
    })
  }, [supabase])
  useEffect(() => {
    load()
    const h = () => load()
    window.addEventListener(ACT_EVENT, h)
    return () => window.removeEventListener(ACT_EVENT, h)
  }, [load])
  return [st, load]
}

export const lab: CSSProperties = { fontFamily: mono, fontSize: 11, color: C.faint, letterSpacing: '0.04em' }

/** Pages whose company picker (?company=) opens on the Portal Customer while acting as its Logistics Manager */
export const SCOPED = ['/templates', '/admin/process-map', '/shipments', '/shipments/new', '/external-organizations']
