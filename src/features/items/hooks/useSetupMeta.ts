import { useCallback, useEffect, useRef, useState } from 'react'
import { useLatest } from '@/shared/lib/useLatest'
import { errMsg } from '@/shared/ui/kit'
import type { Db } from '@/infra/supabase/types'
import { itemxMeta } from '../data/items'
import type { Any } from '../components/setup/shared'

/**
 * The lists of the setup page for one organization (empty: the own one). `meta` is null until the answer for exactly this
 * organization is there, so nothing of one is shown or saved under another; `companies` stays, to choose the next one.
 */
export function useSetupMeta(supabase: Db, company: string, flash: (m: string, ok?: boolean) => void) {
  const [got, setGot] = useState<{ company: string; meta: Any } | null>(null)
  const flashRef = useRef(flash)
  flashRef.current = flash
  const ask = useLatest()
  const reload = useCallback(async () => {
    const latest = ask()
    const { data, error } = await itemxMeta(supabase, { p_tenant: company || null })
    if (!latest()) return
    if (error) flashRef.current(errMsg(error), false)
    else setGot({ company, meta: data as Any })
  }, [ask, supabase, company])
  useEffect(() => {
    reload()
  }, [reload])
  return { meta: got?.company === company ? got.meta : null, companies: (got?.meta.companies || []) as Any[], reload }
}
