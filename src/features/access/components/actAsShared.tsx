'use client'

import { useState, useCallback, useEffect, type CSSProperties } from 'react'
import { createClient } from '@/infra/supabase/client'
import { actAsCurrent } from '../data/access'
import { mono, C } from '@/shared/ui/kit'

export type ActAsState = {
  manager_client_id?: string | null
  manager_client_name?: string | null
  manager_names?: string | null
  types: string[]
  active: boolean
  as_admin?: boolean
  platform?: boolean
  client_id?: string | null
  client_name?: string | null
  company_id?: string | null
  party_type?: string | null
  name?: string | null
  prt_code?: string | null
  started_at?: string | null
  /** May act as an internal user of the company */
  internal_ok?: boolean
  /** The internal user being acted as */
  internal_user_id?: string | null
  /** May act as a partner's External Admin */
  ext_ok?: boolean
  internal_user_name?: string | null
  internal_company_name?: string | null
  internal_departments?: string | null
}

export const ACT_TYPE: Record<string, string> = { CUS: 'Customer', VND: 'Vendor', LSP: 'LSP' }

export const ACT_COLOR = '#F59E0B'

export const ACT_SEARCH: Record<string, string> = {
  INT: 'Search name, username or department',
  CUS: 'Search customer name or code',
  VND: 'Search vendor name or code',
  LSP: 'Search LSP name or code',
}

export const ACT_NONE: Record<string, string> = {
  CUS: 'No customer partners found.',
  VND: 'No vendor partners found.',
  LSP: 'No LSP partners found.',
}

export const ACT_PORTAL: Record<string, string> = { CUS: 'CUSTOMER PORTAL', VND: 'VENDOR PORTAL', LSP: 'LSP PORTAL' }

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

/** Pages whose company picker (?company=) opens on the client while acting as its Logistics Manager */
export const SCOPED = ['/templates', '/admin/process-map', '/shipments', '/shipments/new', '/external-organizations']

/** The Portal Client a Portal Admin is acting for as its Logistics Manager ('' when not) */
export function useActingClient(): string {
  const [st] = useActAs()
  return st?.manager_client_id || ''
}
