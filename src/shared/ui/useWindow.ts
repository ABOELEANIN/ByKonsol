import { useRef, useState } from 'react'

/** One window with the record it changes. A save that ends after the window was closed leaves the next one alone. */
export function useWindow<T>() {
  const [row, setRow] = useState<T | null>(null)
  const nth = useRef(0)
  const show = (r: T | null) => {
    nth.current++
    setRow(r)
  }
  return {
    row,
    open: (r: T) => show(r),
    close: () => show(null),
    change: (to: (r: T) => T) => setRow(r => r && to(r)),
    /** Closes the window that was saved, unless it is closed already */
    save: async (run: () => Promise<boolean>) => {
      const mine = nth.current
      if ((await run()) && mine === nth.current) show(null)
    },
  }
}
