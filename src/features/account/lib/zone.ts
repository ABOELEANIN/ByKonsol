// The time zone of a person: the own choice, else the one of the country of the organization (docs/adr/0081). No React.
import { recordOf } from '@/shared/lib/answers'
import { knownZone } from '@/shared/lib/when'
import { offsetText } from '@/shared/lib/zones'

export type MyZone = { own: string | null; country: string | null }
export const zoneOf = (answer: unknown): string | null => {
  const z = recordOf<MyZone>(answer)
  return z?.own || z?.country || null
}

/** Every zone this browser knows, with those of the person, each with its distance from world time */
export function zoneChoices(mine: MyZone, now = Date.now()) {
  const all = new Set(['UTC', ...Intl.supportedValuesOf('timeZone')])
  for (const z of [mine.own, mine.country]) if (knownZone(z)) all.add(z)
  return [...all].sort().map(value => ({ value, label: `${value} · ${offsetText(value, now)}` }))
}
