import { useEffect } from 'react'
import type { Db } from '@/infra/supabase/types'
import { mapView } from '../../data/map'
import { applyView } from '../../lib/viewSettings'

/** Reads once, when the map opens, what the Portal Super Admin set. Without an answer the map keeps the standard. */
export function useViewSettings(supabase: Db) {
  useEffect(() => {
    let here = true
    mapView(supabase).then(({ data }) => {
      if (here) applyView(data)
    })
    return () => {
      here = false
    }
  }, [supabase])
}
