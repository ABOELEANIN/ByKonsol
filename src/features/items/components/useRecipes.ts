import { useCallback, useEffect, useState } from 'react'
import type { Db } from '@/infra/supabase/types'
import { unread } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { bomMeta, recipeList } from '../data/items'
import { asRow, type Any, type Meta } from './recipesShared'

/** The bills of material of one organization that fit the search, and what its forms need. */
export function useRecipes(supabase: Db, tenant: string | null, q: string) {
  const [meta, setMeta] = useState<Meta | null>(null)
  const [qx, setQx] = useState('')
  const [list, setList] = useState<Any>(asRow({ recipes: [], missing: [], missing_total: 0 }))
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState({ meta: '', list: '' })
  // the answer for another organization or an earlier search may come last: only the newest counts
  const latestMeta = useLatest()
  const latestList = useLatest()

  const loadMeta = useCallback(async () => {
    const newest = latestMeta()
    const answer = await bomMeta(supabase, { p_tenant: tenant })
    if (!newest()) return
    setFailed(f => ({ ...f, meta: unread(answer) }))
    if (!answer.error) setMeta(answer.data as Meta)
  }, [supabase, tenant, latestMeta])
  useEffect(() => {
    loadMeta()
  }, [loadMeta])
  useEffect(() => {
    const t = setTimeout(() => setQx(q), 300)
    return () => clearTimeout(t)
  }, [q])

  const load = useCallback(async () => {
    const newest = latestList()
    setLoading(true)
    const answer = await recipeList(supabase, { p_tenant: tenant, p_q: qx || null })
    if (!newest()) return
    setLoading(false)
    setFailed(f => ({ ...f, list: unread(answer) }))
    if (!answer.error) setList((answer.data || { recipes: [], missing: [] }) as Any)
  }, [supabase, tenant, qx, latestList])
  useEffect(() => {
    load()
  }, [load])

  return { meta, list, loading, failed, loadMeta, load }
}
