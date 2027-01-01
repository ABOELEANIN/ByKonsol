// My MAP: the owner's small pictures for ports, places and vehicles (public/icons/v1/map), on the globe and the flat map.
// Browsers keep them for a year: a picture that is drawn again gets a file name of its own.

/** Vessel type from AIS-style text: container, bulk / general cargo, tanker or ro-ro. */
export function vesselType(t?: string | null): 'CONTAINER' | 'BULK' | 'TANKER' | 'RORO' {
  const x = (t || '').toLowerCase()
  if (/tank|lng|lpg|oil|chemical/.test(x)) return 'TANKER'
  if (/ro-?ro|vehicle|car carrier|pctc/.test(x)) return 'RORO'
  if (/bulk|general|cargo ship|multi/.test(x) && !/container/.test(x)) return 'BULK'
  return 'CONTAINER'
}

const FOLDER = '/icons/v1/map/'
/** Port kinds of W3Port, and the kinds of places a shipment stands at */
const PIN: Record<string, string> = {
  S: 'sea-port',
  A: 'airport',
  D: 'dry-port',
  W: 'waterway',
  M: 'multimodal',
  B: 'border',
  PORT: 'sea-port',
  AIRPORT: 'airport',
  CUSTOMS: 'customs',
  FACTORY: 'factory',
  ZONE: 'free-zone',
  OFFICE: 'office',
}
/** The round sign of a port or place */
export const pinPicture = (kind: string) => `${FOLDER}pin-${PIN[kind] || 'warehouse'}.webp`

const SIGNS = { POL: 'loading', POD: 'discharge', POF: 'filing' }
/** The sign of a port of the chosen shipment; its point is in the middle below */
export const portSign = (role: keyof typeof SIGNS) => `${FOLDER}pin-port-of-${SIGNS[role]}.webp`

const SHIP = { CONTAINER: 'container', BULK: 'bulk', TANKER: 'tanker', RORO: 'roro' }
/** The trucks at home and the courier van; every other truck is the long one. A closed or refrigerated truck without a
 *  picture of its own has the one of the same size. */
const TRUCK: Record<string, string> = {
  ...{ TMOP: 'truck-tmn', TMCL: 'truck-tmn', TMRF: 'truck-tmn' },
  ...{ DBOP: 'truck-dbb', DBCL: 'truck-dbb', DBRF: 'truck-dbb' },
  ...{ JMOP: 'truck-jmb', JMCL: 'truck-jmb', JMRF: 'truck-jmb' },
  ...{ TROP: 'truck-tro', TRCL: 'truck-t45', TRRF: 'truck-t45' },
  DEX: 'van-courier',
}
/** A plane, the right kind of truck or the right kind of ship, seen from above with the front up */
export function vehiclePicture(kind: string, type?: string | null) {
  if (kind === 'FLIGHT') return `${FOLDER}plane.webp`
  return kind === 'TRUCK'
    ? `${FOLDER}${TRUCK[type || ''] || 'truck'}.webp`
    : `${FOLDER}ship-${SHIP[vesselType(type)]}.webp`
}

/** How large a sign is, by the rank of the port (1 = the largest ports) */
const SIZES: Record<string, number[]> = { S: [34, 29, 25, 22, 20], A: [30, 22], D: [24], B: [21] }
function pinPx(kind: string, rank = 9) {
  const sizes = SIZES[kind] || [19]
  return sizes[Math.min(rank, sizes.length) - 1]
}

/** Every sign takes 22 points in its line, whatever its size, so the names stay in one line with the ports */
export function pinHtml(kind: string, rank: number | undefined, shadow: string) {
  const px = pinPx(kind, rank),
    room = (22 - px) / 2
  return `<span style="flex:0 0 auto;width:${px}px;height:${px}px;margin:${room}px 0 ${room}px ${room}px;border-radius:50%;background:url(${pinPicture(kind)}) center/100% 100%;box-shadow:${shadow}"></span>`
}

/** A border has two sides: two signs, the one of the neighbour darker and half behind the first */
export function twinHtml(rank: number | undefined, shadow: string) {
  const one = pinHtml('B', rank, shadow),
    px = pinPx('B', rank),
    behind = `margin-left:${9 - px}px;`
  return (
    one.replace('border-radius', `${behind}border-radius`) +
    one
      .replace('border-radius', 'margin-left:0;filter:brightness(.72);border-radius')
      .replace('<span ', '<span data-nb="1" ')
  )
}
