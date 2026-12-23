'use client'
import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * A value that disappears by itself. A new one starts its own time: without that, the end of an earlier message also took
 * away the message that had just replaced it.
 */
export function useBriefly<T>(ms: number): [T | null, (value: T) => void] {
  const [value, setValue] = useState<T | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const show = useCallback(
    (next: T) => {
      clearTimeout(timer.current)
      setValue(next)
      timer.current = setTimeout(() => setValue(null), ms)
    },
    [ms],
  )
  return [value, show]
}
