import { useEffect, useState, type RefObject } from 'react'
import type { MapSource } from '../lib/mapSource'

const NIGHT_KEY = 'byk-mymap-night'
const MINUTE = 60000

/** Day and night on the globe, as the sun stands now or at the time of the replay. On until somebody switches it off. */
export function useDayNight(w3Ref: RefObject<MapSource | null>, ready: boolean, nowMs: number) {
  const [night, setNight] = useState(true)
  useEffect(() => {
    try {
      if (localStorage.getItem(NIGHT_KEY) === '0') setNight(false)
    } catch {
      /* private mode */
    }
  }, [])
  const at = Math.floor(nowMs / MINUTE) * MINUTE
  useEffect(() => {
    if (ready) w3Ref.current?.setSun(night ? at : null)
  }, [ready, night, at, w3Ref])
  const toggleNight = () => {
    setNight(!night)
    try {
      localStorage.setItem(NIGHT_KEY, night ? '0' : '1')
    } catch {
      /* private mode */
    }
  }
  return { night, toggleNight }
}
