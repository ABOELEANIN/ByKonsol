import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { CloseUpStage } from '../../lib/closeup'
import { everySecond, timeNow } from '../../lib/clock'
import { urgentClocks } from '../../lib/portDays'
import { cargoColors, closeUpPlace, closeUpShips, closeUpSpec } from '../../lib/closeUpOf'
import type { CloseUpTarget, PortPin } from '../../lib/closeUpOf'
import { placeKey, type Sel } from '../../lib/map-helpers'
import { isUnderway, type MapData } from '../../lib/mapLib'
import { useVehicles } from '@/shared/ui/VehicleName'
import { variantName, vehicleOf } from '@/shared/lib/vehicles'

/** The close-up's own code comes with the first one that opens, so that the map opens sooner */
const loadStage = async () => {
  const [stage, { realModels }] = await Promise.all([import('../../lib/closeup'), import('../../lib/realModels')])
  return { Stage: stage.CloseUpStage, T: await stage.loadThree(), realModels }
}

/** What is looked at from close by, and which cargo is marked there */
export function useCloseUpTarget() {
  const [closeUp, setCloseUp] = useState<CloseUpTarget | null>(null)
  const [cargoSel, setCargoSel] = useState<string | null>(null)
  const [unitSel, setUnitSel] = useState<number | null>(null)
  const exitCloseUp = () => {
    setCloseUp(null)
    setCargoSel(null)
  }
  // which of its vehicles, containers or ULDs was clicked ends with the next choice of a shipment
  const chooseCargo = (ref: string | null, unit?: number) => {
    setCargoSel(ref)
    setUnitSel(unit ?? null)
  }
  return { closeUp, setCloseUp, cargoSel, unitSel, setCargoSel: chooseCargo, exitCloseUp }
}

type In = {
  target: ReturnType<typeof useCloseUpTarget>
  data: MapData | null
  globe: boolean
  w3Ready: boolean
  w3El: RefObject<HTMLDivElement | null>
  stageRef: RefObject<CloseUpStage | null>
  setSel: (sel: Sel) => void
}

/** One carrier or place on its own, with every shipment of the organization on it */
export function useCloseUp({ target, data, globe, w3Ready, w3El, stageRef, setSel }: In) {
  const { closeUp, setCloseUp, cargoSel, setCargoSel, exitCloseUp } = target
  const [portCu, setPortCu] = useState<PortPin | null>(null)
  const closeUpRef = useRef(closeUp)
  closeUpRef.current = closeUp
  const leaveRef = useRef(exitCloseUp)
  leaveRef.current = exitCloseUp

  const openCloseUp = (to: Sel) => {
    if (!to || !data || !globe) return
    if (to.type !== 'ship') {
      setSel(to)
      setCargoSel(null)
      setCloseUp(to)
      return
    }
    const s = data.shipments.find(x => x.id === to.id)
    if (!s) return
    setSel(to)
    setCargoSel(s.reference)
    if (isUnderway(s) && s.carrier_key) setCloseUp({ type: 'carrier', key: s.carrier_key })
    else if (s.lat != null && s.lon != null) setCloseUp({ type: 'place', key: placeKey(s) })
  }
  const cuShips = useMemo(() => closeUpShips(closeUp, data, portCu), [closeUp, data, portCu])
  const cuColor = useMemo(() => cargoColors(cuShips), [cuShips])
  const cuCarrier = closeUp?.type === 'carrier' ? data?.carriers.find(c => c.key === closeUp.key) || null : null
  const cuPlace = useMemo(() => closeUpPlace(closeUp, data, portCu), [closeUp, data, portCu])
  const cuSpec = useMemo(
    () => closeUp && closeUpSpec(closeUp.key, cuShips, cuCarrier, cuPlace),
    [closeUp, cuShips, cuCarrier, cuPlace],
  )
  const cuSig = cuSpec ? JSON.stringify(cuSpec) : ''
  // the close-up is drawn with three.js, loaded the first time one opens
  const [stageReady, setStageReady] = useState(false)
  useEffect(() => {
    if (!w3Ready || !cuSpec || stageRef.current) return
    let gone = false
    loadStage()
      .then(({ Stage, T, realModels }) => {
        if (gone || stageRef.current || !w3El.current) return
        const st = (stageRef.current = new Stage(w3El.current, T, realModels))
        st.onZoomOut = () => {
          leaveRef.current()
        }
        st.onCargo = setCargoSel
        setStageReady(true)
      })
      .catch(() => {
        if (!gone) setCloseUp(null)
      })
    return () => {
      gone = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cuSig is the key of cuSpec
  }, [w3Ready, cuSig])
  useEffect(() => {
    const st = stageRef.current
    if (!stageReady || !st) return
    if (cuSpec) st.openCloseUp(cuSpec)
    else {
      st.closeCloseUp()
      if (closeUpRef.current) setCloseUp(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cuSig is the key of cuSpec
  }, [stageReady, cuSig])
  // a scene opens as a whole, also with the cargo of a shipment marked; the camera goes to what is chosen after that
  const markedIn = useRef('')
  useEffect(() => {
    if (!stageReady) return
    if (markedIn.current === cuSig) stageRef.current?.focusCargo(cargoSel)
    else stageRef.current?.markCargo(cargoSel)
    markedIn.current = cuSig
  }, [stageReady, cuSig, cargoSel, stageRef])
  // after the drawing: the signs over the cargo are made with it
  useEffect(() => {
    if (!stageReady || !cuSig) return
    const show = () =>
      stageRef.current?.setDays(Object.fromEntries(cuShips.map(s => [s.reference, urgentClocks(s, timeNow())])))
    show()
    return everySecond(show)
  }, [stageReady, cuSig, cuShips, stageRef])
  const { all } = useVehicles(!!cuSig)
  useEffect(() => {
    if (!stageReady || !cuSig || !all) return
    stageRef.current?.setVehicleNames(code => {
      const own = vehicleOf(all, code)
      return own ? [own.vehicle.name, ...variantName(own.variant)] : []
    })
  }, [stageReady, cuSig, all, stageRef])
  return {
    ...{ setPortCu, openCloseUp, cuShips, cuColor, cuCarrier, cuPlace, cuSpec, stageReady },
    inCloseUp: !!(closeUp && cuSpec && globe),
  }
}
