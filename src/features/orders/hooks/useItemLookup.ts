'use client'
import { useEffect, useState } from 'react'
import type { Db } from '@/infra/supabase/types'
import { searchItems } from '../data/items'
import { markMissing, norm, type Hit } from '../lib/itemRules'

/** Looks for the typed code in the goods and services, 250 ms after typing stops, and says whether it is there */
export function useItemLookup(supabase: Db, company: string, code: string) {
  const [hits, setHits] = useState<Hit[]>([])
  const [state, setState] = useState<'' | 'linked' | 'missing' | 'checking'>('')

  useEffect(() => {
    const q = code.trim()
    if (!company || !q) {
      setHits([])
      setState('')
      return
    }
    setState(s => (s === 'linked' ? s : 'checking'))
    let live = true
    const t = setTimeout(async () => {
      const { data, error } = await searchItems(supabase, { p_tenant: company, p_q: q, p_limit: 8 })
      if (!live) return
      if (error) return setState('') // not "missing": nobody looked
      const list = (data || []) as Hit[]
      setHits(list)
      const ok = list.some(h => h.item_code === norm(q))
      setState(ok ? 'linked' : 'missing')
      markMissing(q, !ok)
    }, 250)
    return () => {
      live = false
      clearTimeout(t)
      markMissing(q, false)
    }
  }, [code, company, supabase])

  return { hits, state, setLinked: () => setState('linked') }
}
