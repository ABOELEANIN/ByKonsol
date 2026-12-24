import { useEffect, useState } from 'react'

/** What My MAP remembers in this browser: the buttons on the map and Settings > MY MAP SETTINGS change the same choice. */
export const NIGHT_KEY = 'byk-mymap-night'
export const FLOW_KEY = 'byk-mymap-flows'

/** A choice that is on until somebody switches it off; without storage it is simply forgotten. */
export function useRemembered(key: string) {
  const [on, setOn] = useState(true)
  useEffect(() => {
    try {
      if (localStorage.getItem(key) === '0') setOn(false)
    } catch {
      /* private mode */
    }
  }, [key])
  const toggle = () => {
    setOn(!on)
    try {
      localStorage.setItem(key, on ? '0' : '1')
    } catch {
      /* private mode */
    }
  }
  return [on, toggle] as const
}
