import { useCallback, useRef } from 'react'

/** Gives each question a number. An answer counts only while no newer question was asked. */
export function useLatest() {
  const round = useRef(0)
  return useCallback(() => {
    const mine = ++round.current
    return () => mine === round.current
  }, [])
}
