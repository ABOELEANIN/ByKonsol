import { useEffect, type RefObject } from 'react'
import type { MapSource } from '../../lib/mapSource'
import { FLOW_KEY, useRemembered } from '../../lib/remembered'

/** The routes of the carriers, shown or hidden; the browser remembers the choice */
export function useRoutesSwitch(w3Ready: boolean, w3Ref: RefObject<MapSource | null>) {
  const [flows, toggleFlows] = useRemembered(FLOW_KEY)
  useEffect(() => {
    if (w3Ready) w3Ref.current?.setFlowsVisible(flows)
  }, [w3Ready, flows, w3Ref])
  return { flows, toggleFlows }
}
