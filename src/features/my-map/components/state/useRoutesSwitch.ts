import { useEffect, useState, type RefObject } from 'react'
import { FLOW_KEY } from '../../lib/map-helpers'
import type { MapSource } from '../../lib/mapSource'

/** The routes of the carriers, shown or hidden; the browser remembers the choice */
export function useRoutesSwitch(w3Ready: boolean, w3Ref: RefObject<MapSource | null>) {
  const [flows, setFlows] = useState(true)
  useEffect(() => {
    try {
      if (localStorage.getItem(FLOW_KEY) === '0') setFlows(false)
    } catch {
      /* ignore */
    }
  }, [])
  const toggleFlows = () => {
    const v = !flows
    setFlows(v)
    try {
      localStorage.setItem(FLOW_KEY, v ? '1' : '0')
    } catch {
      /* ignore */
    }
  }
  useEffect(() => {
    if (w3Ready) w3Ref.current?.setFlowsVisible(flows)
  }, [w3Ready, flows, w3Ref])
  return { flows, toggleFlows }
}
