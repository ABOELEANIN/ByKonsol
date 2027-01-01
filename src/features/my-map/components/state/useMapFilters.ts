import { useMemo, useState } from 'react'
import {
  carriersOf,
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
import { choicesOf, keptChoices } from '../../lib/mapChoices'
import type { MapData } from '../../lib/mapLib'
import type { Search } from './useSearch'

const NONE: never[] = []

/** What is chosen in the filter panel, and what it offers */
function usePanel(liveData: MapData | null) {
  const [fLoad, setFLoad] = useState('')
  const [fEquipment, setFEquipment] = useState('')
  const [fModule, setFModule] = useState('')
  const [fPartner, setFPartner] = useState('')
  const [fLsp, setFLsp] = useState('')
  const [fPort, setFPort] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(false)
  /** The flow narrows the load types, and the load type narrows the equipment */
  const narrowTo = (flow: string, load: string) => {
    const stays = keptChoices(liveData?.shipments || NONE, flow, load, fEquipment)
    setFModule(flow)
    setFLoad(stays.load)
    setFEquipment(stays.equipment)
  }
  /** Another organization has other modules, partners and ports */
  const clearPanel = () => {
    setFLoad('')
    setFEquipment('')
    setFModule('')
    setFPartner('')
    setFLsp('')
    setFPort('')
  }
  return {
    ...{
      fLoad,
      setFLoad: (load: string) => narrowTo(fModule, load),
      fEquipment,
      setFEquipment,
      fModule,
      setFModule: (flow: string) => narrowTo(flow, fLoad),
      fPartner,
      setFPartner,
      fLsp,
      setFLsp,
      fPort,
      setFPort,
      filtersOpen,
      setFiltersOpen,
    },
    clearPanel,
    opts: useMemo(() => choicesOf(liveData?.shipments || NONE, fModule, fLoad), [liveData, fModule, fLoad]),
    nFilters: [fLoad, fEquipment, fModule, fPartner, fLsp, fPort].filter(Boolean).length,
  }
}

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
  const panel = usePanel(liveData)
  const { fLoad, fEquipment, fModule, fPartner, fLsp, fPort, clearPanel } = panel
  const [kpi, setKpi] = useState('')
  const [cxLayer, setCxLayer] = useState(false)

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
    ...panel,
    ...{ ships, carriers, clearFilters },
    listShips: useMemo(() => listed(ships, showsDelivered), [ships, showsDelivered]),
    total: useMemo(() => listed(all, showsDelivered).length, [all, showsDelivered]),
    places: useMemo(() => placesOf(ships), [ships]),
    flowOf: useMemo(() => flowsOf(ships), [ships]),
    kpiCounts: useMemo(() => kpiCountsOf(ofStatus, nowMs), [ofStatus, nowMs]),
    counts: useMemo(() => statusCountsOf(ofKpi), [ofKpi]),
    perCompany: useMemo(
      () => perOrganization(organizations || NONE, baseShips, nowMs),
      [organizations, baseShips, nowMs],
    ),
    cxMissing: useMemo(() => all.filter(hasMissing).length, [all]),
  }
}
