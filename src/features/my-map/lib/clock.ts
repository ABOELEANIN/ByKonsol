// The time now, by the clock of the database: the timers of the map are right on a computer whose own clock is wrong.
let ahead = 0

/** Every answer of the map says what time it is there */
export function setClock(now: string | undefined) {
  const at = now ? Date.parse(now) : NaN
  if (!isNaN(at)) ahead = at - Date.now()
}
export const timeNow = () => Date.now() + ahead

const listeners = new Set<() => void>()
let timer = 0
/** Calls back every second; one timer for the whole page */
export function everySecond(run: () => void) {
  listeners.add(run)
  if (!timer) timer = window.setInterval(() => document.hidden || listeners.forEach(f => f()), 1000)
  return () => {
    listeners.delete(run)
    if (listeners.size) return
    window.clearInterval(timer)
    timer = 0
  }
}
