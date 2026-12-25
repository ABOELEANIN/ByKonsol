'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { errorText } from '@/shared/lib/format'
import { useLatest } from '@/shared/lib/useLatest'
import { orgAdminFind } from '../data/orgAdmin'
import type { Company } from '../lib/companies'

/** Organizations by a part of their name or a number, the general directory included; asked a moment after the last letter. */
export function useOrgSearch(search: string) {
  const supabase = useMemo(() => createClient(), [])
  const [found, setFound] = useState<Company[]>([])
  const [why, setWhy] = useState('')
  const ask = useLatest()
  const q = search.trim()
  const again = useCallback(async () => {
    const latest = ask()
    if (q.length < 2) {
      setFound([])
      setWhy('')
      return
    }
    const { data, error } = await orgAdminFind(supabase, { p_q: q })
    if (!latest()) return
    setWhy(error ? errorText(error) : '')
    setFound((data || []) as Company[])
  }, [ask, q, supabase])
  useEffect(() => {
    const wait = setTimeout(again, q.length < 2 ? 0 : 300)
    return () => clearTimeout(wait)
  }, [again, q])
  return { found, why, again }
}
