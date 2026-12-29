import { useMemo, useState } from 'react'
import {
  carriersOf,
  choicesOf,
  flowsOf,
  hasMissing,
  inKpi,
  kpiCountsOf,
  listed,
  passes,
  perOrganization,
  placesOf,
  statusCountsOf,
} from '../../lib/mapFilter'
import type { MapData } from '../../lib/mapLib'
import type { Search } from './useSearch'

const NONE: never[] = []

/** Which shipments are shown: search, direction, transport, the filter panel, the counts and the customs layer */
export function useMapFilters(
  data: MapData | null,
  liveData: MapData | null,
  nowMs: number,
  multi: boolean,
  { q, orders }: Search,
) {
  const [dir, setDir] = useState('')
  const [mode, setMode] = useState('')
  const [status, setStatus] = useState('')
  const [fLoad, setFLoad] = useState('')
  const [fEquipment, setFEquipment] = useState('')
  const [fModule, setFModule] = useState('')
  const [fPartner, setFPartner] = useState('')
  const [fLsp, setFLsp] = useState('')
  const [fPort, setFPort] = useState('')
  const [kpi, setKpi] = useState('')
  const [cxLayer, setCxLayer] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)

  const all = data?.shipments || NONE
  const baseShips = useMemo(() => {
    const f = {
      dir,
      mode,
      load: fLoad,
      equipment: fEquipment,
      module: fModule,
      partner: fPartner,
      lsp: fLsp,
      port: fPort,
      customs: cxLayer,
      q,
      orders,
    }
    return all.filter(s => passes(s, f))
  }, [all, dir, mode, fLoad, fEquipment, fModule, fPartner, fLsp, fPort, cxLayer, q, orders])
  const ofStatus = useMemo(() => baseShips.filter(s => !status || s.status === status), [baseShips, status])
  const ofKpi = useMemo(() => baseShips.filter(s => inKpi(s, kpi, nowMs)), [baseShips, kpi, nowMs])
  const ships = useMemo(() => ofStatus.filter(s => inKpi(s, kpi, nowMs)), [ofStatus, kpi, nowMs])
  const searching = !!q.trim()
  const showsDelivered = searching || status === 'DELIVERED' || kpi === 'DELIVERED_WEEK'
  const carriers = useMemo(() => carriersOf(data?.carriers || NONE, ships, searching), [data, ships, searching])
  const organizations = multi ? liveData?.companies : null

  /** Another organization has other modules, partners and ports */
  const clearPanel = () => {
    setFLoad('')
    setFEquipment('')
    setFModule('')
    setFPartner('')
    setFLsp('')
    setFPort('')
  }
  const clearFilters = () => {
    clearPanel()
    setKpi('')
    setStatus('')
    setDir('')
    setMode('')
    setCxLayer(false)
  }
  return {
    ...{ dir, setDir, mode, setMode, status, setStatus, kpi, setKpi, cxLayer, setCxLayer },
    ...{
      fLoad,
      setFLoad,
      fEquipment,
      setFEquipment,
      fModule,
      setFModule,
      fPartner,
      setFPartner,
      fLsp,
      setFLsp,
      fPort,
      setFPort,
      filtersOpen,
      setFiltersOpen,
    },
    ...{ ships, carriers, clearPanel, clearFilters },
    listShips: useMemo(() => listed(ships, showsDelivered), [ships, showsDelivered]),
    total: useMemo(() => listed(all, showsDelivered).length, [all, showsDelivered]),
    places: useMemo(() => placesOf(ships), [ships]),
    flowOf: useMemo(() => flowsOf(ships), [ships]),
    kpiCounts: useMemo(() => kpiCountsOf(ofStatus, nowMs), [ofStatus, nowMs]),
    counts: useMemo(() => statusCountsOf(ofKpi), [ofKpi]),
    opts: useMemo(() => choicesOf(liveData?.shipments || NONE), [liveData]),
    perCompany: useMemo(
      () => perOrganization(organizations || NONE, baseShips, nowMs),
      [organizations, baseShips, nowMs],
    ),
    cxMissing: useMemo(() => all.filter(hasMissing).length, [all]),
    nFilters: [fLoad, fEquipment, fModule, fPartner, fLsp, fPort].filter(Boolean).length,
  }
}
