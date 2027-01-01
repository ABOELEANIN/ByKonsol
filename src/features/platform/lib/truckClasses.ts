// How the trucks are classified in ICON LIBRARY and APP GRAPHICS SETTINGS (the owner, 1 January 2027).
import { TRUCKS } from '@/shared/lib/loadTypes'

const CLASSES: [string, RegExp][] = [
  ['Tomnya', /^TM/],
  ['Dababa', /^DB/],
  ['Jumbo', /^JM/],
  ['Trailer', /^T(R|FCL)/],
  ['Van', /^PVAN/],
]
/** The truck types of each class, in the order of the owner */
export const TRUCK_CLASSES = CLASSES.map(([title, codes]) => ({
  title,
  trucks: TRUCKS.filter(t => codes.test(t.code)),
}))
