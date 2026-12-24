import { useEffect, type RefObject } from 'react'
import type { MapSource } from '../lib/mapSource'
import { NIGHT_KEY, useRemembered } from '../lib/remembered'

const MINUTE = 60000

/** Day and night on the globe, as the sun stands now or at the time of the replay. On until somebody switches it off. */
export function useDayNight(w3Ref: RefObject<MapSource | null>, ready: boolean, nowMs: number) {
  const [night, toggleNight] = useRemembered(NIGHT_KEY)
  const at = Math.floor(nowMs / MINUTE) * MINUTE
  useEffect(() => {
    if (ready) w3Ref.current?.setSun(night ? at : null)
  }, [ready, night, at, w3Ref])
  return { night, toggleNight }
}
