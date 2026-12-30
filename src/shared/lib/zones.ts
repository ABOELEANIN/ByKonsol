// The names of time zones and how far they are ahead of world time. Kept apart from when.ts, which every page downloads.
import { ahead, ownZone } from './when'

/** The zone in which dates are shown now */
export const zoneNow = () => ownZone() ?? Intl.DateTimeFormat().resolvedOptions().timeZone

const two = (n: number) => String(n).padStart(2, '0')
/** UTC+02:00 */
export function offsetText(zone: string, t = Date.now()) {
  const minutes = Math.round(ahead(t, zone) / 60_000)
  return `UTC${minutes < 0 ? '-' : '+'}${two(Math.floor(Math.abs(minutes) / 60))}:${two(Math.abs(minutes) % 60)}`
}
