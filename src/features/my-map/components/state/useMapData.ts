import { useEffect, useMemo, useState } from 'react'
import { mapRpc } from '@/infra/cache/mapAnswers'
import type { Db } from '@/infra/supabase/types'
import { errorText } from '@/shared/lib/format'
import { setClock } from '../../lib/clock'
import { POLL_MS } from '../../lib/map-helpers'
import type { Carrier, MapData } from '../../lib/mapLib'
import { applyStatuses } from '../../lib/statuses'

type Routes = Record<string, Carrier['route']>

/** The shipments and carriers of the chosen organization ('' = all), asked again every minute or so */
export function useMapData(supabase: Db, company: string) {
  const [answer, setAnswer] = useState<MapData | null>(null)
  const [routes, setRoutes] = useState<Routes>({})
  const [err, setErr] = useState('')
  const [updated, setUpdated] = useState<Date | null>(null)

  useEffect(() => {
    // an answer for the organization chosen before comes too late
    let gone = false
    const show = (d: unknown, withRoutes: boolean, kept: boolean) => {
      const md = d as MapData
      if (gone || !Array.isArray(md?.carriers)) return
      if (withRoutes) setRoutes(Object.fromEntries(md.carriers.map(c => [c.key, c.route])))
      applyStatuses(md.statuses)
      setAnswer(md)
      if (kept) return // an older copy: why there is no new answer stays on the screen
      setClock(md.now)
      setErr('')
      setUpdated(new Date())
    }
    const load = async (withRoutes: boolean) => {
      const { data, error } = await mapRpc(
        supabase,
        'fn_my_map',
        { p_company: company || null, p_routes: withRoutes },
        withRoutes ? (kept: unknown) => show(kept, true, true) : undefined,
      ).catch((e: unknown) => ({ data: null, error: { message: errorText(e) } }))
      if (gone) return
      if (error) setErr(error.message)
      else show(data, withRoutes, false)
    }
    setErr('')
    load(true)
    const t = setInterval(() => {
      if (!document.hidden) load(false)
    }, POLL_MS)
    return () => {
      gone = true
      clearInterval(t)
    }
  }, [supabase, company])

  // until the answer is there, and when there is none: never the shipments of another organization
  const liveData = useMemo(
    () =>
      answer && company
        ? { ...answer, shipments: answer.shipments.filter(s => s.organization_id === company) }
        : answer,
    [answer, company],
  )
  return { liveData, routes, err, setErr, updated }
}
