// The time zone of the signed-in person, for the frame around every page.
import type { Db } from '@/infra/supabase/types'
import { myTimeZone } from './data/account'
import { zoneOf } from './lib/zone'

/** Null when it is not known, or when the question got no answer: dates are then in the zone of the device, and the page opens. */
export const readMyZone = async (db: Db) => zoneOf((await myTimeZone(db)).data)
