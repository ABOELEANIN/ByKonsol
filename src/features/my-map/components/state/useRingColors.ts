import { useMemo } from 'react'
import { CAT, CAT_ORDER, COMPANY_COLORS, worstCat, type MapData, type Ship } from '../../lib/mapLib'

/** Who looks at the map; `multi`: the shipments of several organizations are on it */
export function rolesOf(live: MapData | null, isAdmin: boolean, company: string) {
  const admin = isAdmin || !!live?.is_admin
  const several = (live?.companies?.length || 0) > 1
  return { admin, director: !!live?.is_director, multi: admin && !company && several }
}

const GREY = '#64748B'
/** The colour of the organization most of the shipments belong to; grey when there are several */
function companyRing(list: Ship[], colors: Record<string, string>) {
  const ids = new Set(list.map(s => s.organization_id))
  return ids.size > 1 ? GREY : colors[list[0].organization_id] || GREY
}

/** Halo colour of a group of shipments: their most urgent state, or their organization in the director view. */
export function useRingColors(live: MapData | null, byCompany: boolean, now: number) {
  const compColor = useMemo(
    () => Object.fromEntries((live?.companies || []).map((c, i) => [c.id, COMPANY_COLORS[i % COMPANY_COLORS.length]])),
    [live],
  )
  const ringOf = (list: Ship[]) =>
    byCompany && list.length ? companyRing(list, compColor) : CAT[worstCat(list, now)].color
  const priOf = (list: Ship[]) => 3 - CAT_ORDER.indexOf(worstCat(list, now))
  return { compColor, ringOf, priOf }
}
