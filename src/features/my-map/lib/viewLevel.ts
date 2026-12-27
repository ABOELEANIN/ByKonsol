import { fmtNum } from './mapLib'

/** How far the globe is looked at from, in km, and the 3D scene of the close-up in the measure of its model */
type View = 'globe' | 'closeUp'

const text: Record<View, string> = { globe: '…', closeUp: '…' }
const at: Record<View, HTMLElement | null> = { globe: null, closeUp: null }

/** The number changes with every picture, so it is written into its place without drawing the page again */
function write(view: View, now: string) {
  if (text[view] === now) return
  text[view] = now
  const el = at[view]
  if (el) el.textContent = now
}

/** Far away the last digits would only flicker */
function rounded(km: number) {
  const step = km >= 10_000 ? 100 : km >= 1000 ? 10 : km >= 10 ? 1 : 0.1
  return Math.round(km / step) * step
}

export const showGlobeLevel = (metres: number) => write('globe', `${fmtNum(rounded(metres / 1000), 1)} km`)
export const showCloseUpLevel = (dist: number) => write('closeUp', fmtNum(dist, 1))

export function placeLevel(view: View, el: HTMLElement | null) {
  at[view] = el
  if (el) el.textContent = text[view]
}
