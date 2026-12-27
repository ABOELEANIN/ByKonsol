// How far the download of the map pictures is. It stands apart from mapcache.ts, which is loaded only when it is needed:
// the side menu shows this line to everybody.

export type MapProgress = {
  /** pictures kept, of those asked for, in percent; 100 only when nothing is missing */
  pct: number
  complete: boolean
  /** false while it waits: no connection, or no room left on this device */
  busy: boolean
}
let now: MapProgress | null = null
const hearers = new Set<() => void>()

/** null: nothing was asked for (a person without My MAP), or the answer is not there yet */
export const mapProgress = () => now
export function onMapProgress(f: () => void) {
  hearers.add(f)
  return () => void hearers.delete(f)
}

export type SetOfPictures = { total: number; at: number; done: boolean; rests: boolean }
export function tellMapProgress(sets: SetOfPictures[]) {
  const total = sets.reduce((n, s) => n + s.total, 0)
  if (!total) return
  const kept = sets.reduce((n, s) => n + (s.done ? s.total : Math.min(s.at, s.total)), 0)
  const complete = sets.every(s => s.done)
  now = {
    pct: complete ? 100 : Math.min(99, Math.floor((kept / total) * 100)),
    complete,
    busy: sets.some(s => !s.done && !s.rests),
  }
  hearers.forEach(f => f())
}
