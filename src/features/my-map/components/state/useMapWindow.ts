import { useEffect, useLayoutEffect, useRef, useState } from 'react'

type InCloseUp = { open: boolean; leave: () => void }

/** Size of the map, phone width, full screen, and which panels are open */
export function useMapWindow(startFull: boolean, closeUp: InCloseUp) {
  const [listOpen, setListOpen] = useState(true)
  const [full, setFull] = useState<'' | 'api' | 'css'>(startFull ? 'css' : '')
  const [wrapH, setWrapH] = useState(0)
  const [narrow, setNarrow] = useState(false)
  const [sheetMin, setSheetMin] = useState(false)
  const [legendOpen, setLegendOpen] = useState(false)
  const [mapOpt, setMapOpt] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const closeUpRef = useRef(closeUp)
  closeUpRef.current = closeUp

  // phones and narrow windows: the list and the details become sheets over the map
  useEffect(() => {
    const f = () => setNarrow(window.innerWidth < 720)
    f()
    window.addEventListener('resize', f)
    return () => window.removeEventListener('resize', f)
  }, [])
  useEffect(() => {
    if (narrow) setListOpen(false)
  }, [narrow])

  // the map fills the rest of the window height
  useLayoutEffect(() => {
    const fit = () => {
      const el = wrapRef.current
      if (!el) return
      const top = el.getBoundingClientRect().top + window.scrollY
      setWrapH(
        Math.max(
          window.innerWidth < 720 ? 360 : 420,
          Math.round(window.innerHeight - top - (window.innerWidth < 720 ? 8 : 16)),
        ),
      )
    }
    fit()
    window.addEventListener('resize', fit)
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null
    if (ro && wrapRef.current?.parentElement) ro.observe(wrapRef.current.parentElement)
    return () => {
      window.removeEventListener('resize', fit)
      if (ro) ro.disconnect()
    }
  }, [])

  // full screen: the browser's own full screen, or a full-window view where that is not available
  useEffect(() => {
    const onChange = () => setFull(f => (document.fullscreenElement ? f : ''))
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (closeUpRef.current.open) closeUpRef.current.leave()
      else setFull(f => (f === 'css' ? '' : f))
    }
    document.addEventListener('fullscreenchange', onChange)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      window.removeEventListener('keydown', onKey)
    }
  }, [])
  const toggleFull = () => {
    if (full === 'api') {
      document.exitFullscreen().catch(() => setFull(''))
      return
    }
    if (full === 'css') {
      setFull('')
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
      return
    }
    // the browser shows nothing outside the part that is full screen, and STOP of ACT AS has to stay in sight
    if (document.querySelector('.byk-actbar')) {
      setFull('css')
      document.documentElement.requestFullscreen?.().catch(() => {})
      return
    }
    const el = wrapRef.current
    if (el && el.requestFullscreen && document.fullscreenEnabled)
      el.requestFullscreen()
        .then(() => setFull('api'))
        .catch(() => setFull('css'))
    else setFull('css')
  }

  return {
    ...{ wrapRef, wrapH, full, toggleFull, narrow, listOpen, setListOpen },
    ...{ sheetMin, setSheetMin, legendOpen, setLegendOpen, mapOpt, setMapOpt },
  }
}
