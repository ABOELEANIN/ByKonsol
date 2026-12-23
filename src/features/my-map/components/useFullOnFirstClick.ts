import { useEffect } from 'react'

/** A browser allows full screen only after a click or a key. Where the sign-in could not ask for it (Google, LinkedIn,
 *  two-step sign-in, a reload), the first click on the map that fills the window does. */
export function useFullOnFirstClick(on: boolean) {
  useEffect(() => {
    if (!on || !document.fullscreenEnabled || document.fullscreenElement) return
    const go = (e: PointerEvent) => {
      const at = e.target as Element | null
      if (!at?.closest?.('.byk-mapwrap')) return
      window.removeEventListener('pointerup', go, true)
      // the button that leaves the full window keeps its own meaning
      if (document.fullscreenElement || at.closest('[data-full-toggle]')) return
      document.documentElement.requestFullscreen().catch(() => {})
    }
    window.addEventListener('pointerup', go, true)
    return () => window.removeEventListener('pointerup', go, true)
  }, [on])
}
