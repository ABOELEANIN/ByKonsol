import type React from 'react'
import { useEffect, useMemo, useState } from 'react'
import { mapRpc } from '@/infra/cache/mapAnswers'
import type { Db } from '@/infra/supabase/types'
import { type LMap, esc, leaflet } from '../../lib/map-helpers'
import type { Ship } from '../../lib/mapLib'
import type { MapSource } from '../../lib/mapSource'
import { SIGN_PX, shipPortLabel, shipPortsOf, shipPortTitle, signsHtml, type ShipmentPlace } from '../../lib/shipPorts'

type In = {
  supabase: Db
  setErr: (message: string) => void
  /** what was chosen: the signs show when that is one shipment */
  ships: Ship[]
  w3Ready: boolean
  mapReady: boolean
  w3Ref: React.RefObject<MapSource | null>
  mapRef: React.RefObject<LMap | null>
}
const NONE: ShipmentPlace[] = []

/** The ports of loading, discharge and filing of the chosen shipment, on the globe and the flat map */
export function useShipPorts({ supabase, setErr, ships, w3Ready, mapReady, w3Ref, mapRef }: In) {
  const [read, setRead] = useState<{ id: string; rows: ShipmentPlace[] } | null>(null)
  const id = ships.length === 1 && !ships[0].is_sample ? ships[0].id : ''
  useEffect(() => {
    if (!id) return
    let off = false
    const take = (rows: ShipmentPlace[] | null) => {
      if (!off) setRead({ id, rows: rows || NONE })
    }
    mapRpc<ShipmentPlace[]>(supabase, 'fn_shipment_places', { p_shipment: id }, take).then(({ data, error }) => {
      if (!error) take(data)
      else if (!off) setErr(error.message)
    })
    return () => {
      off = true
    }
  }, [supabase, id, setErr])
  const rows = id && read?.id === id ? read.rows : NONE
  const ports = useMemo(() => shipPortsOf(rows), [rows])

  useEffect(() => {
    if (w3Ready) w3Ref.current?.setShipPorts(ports)
  }, [w3Ready, w3Ref, ports])
  useEffect(() => {
    const L = leaflet(),
      map = mapRef.current
    if (!mapReady || !L || !map || !ports.length) return
    const marks = ports.map(p =>
      L.marker([p.lat, p.lon], {
        icon: L.divIcon({
          html: signsHtml(p),
          className: 'byk-mm',
          iconSize: [SIGN_PX, SIGN_PX],
          iconAnchor: [SIGN_PX / 2, SIGN_PX],
        }),
        zIndexOffset: 1900,
        title: shipPortTitle(p),
      })
        .bindTooltip(esc(shipPortLabel(p)), { direction: 'top', offset: [0, -SIGN_PX] })
        .addTo(map),
    )
    return () => marks.forEach(m => m.remove())
  }, [mapReady, mapRef, ports])
  return ports
}
