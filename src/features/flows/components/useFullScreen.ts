import { useEffect, useRef, useState } from 'react'

/** Full screen: the element takes the whole screen, or the whole page where the browser does not allow that. */
export function useFullScreen() {
  const rootRef = useRef<HTMLDivElement>(null)
  const [real, setReal] = useState(false)
  const [fsPage, setFsPage] = useState(false)
  useEffect(() => {
    if (!fsPage) return
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFsPage(false)
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [fsPage])
  useEffect(() => {
    const on = () => setReal(!!document.fullscreenElement && document.fullscreenElement === rootRef.current)
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])
  function toggleFs() {
    if (document.fullscreenElement) return void document.exitFullscreen?.()
    if (fsPage) return setFsPage(false)
    const asked = rootRef.current?.requestFullscreen?.()
    if (!asked) setFsPage(true)
    else asked.catch(() => setFsPage(true))
  }
  return { rootRef, fsPage, fs: real || fsPage, toggleFs }
}
