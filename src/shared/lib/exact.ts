// Exact arithmetic for money and quantities: a JavaScript number cannot hold 0.1 + 0.2. Here the digits are whole numbers.

type Num = number | string | null | undefined
const FINE = 12
const [NONE, TWO, TEN] = [BigInt(0), BigInt(2), BigInt(10)] as const

/** Without an exponent: 1e-7 is 0.0000001. Anything that is no number counts as 0. */
function plain(value: Num) {
  const n = Number(value)
  if (!n || !Number.isFinite(n)) return '0'
  const text = String(value).trim()
  return /^-?\d*\.?\d*$/.test(text) ? text : n.toFixed(FINE)
}
/** The number as whole steps of 10^-12 */
function steps(value: Num) {
  const text = plain(value)
  const [whole, part = ''] = text.replace('-', '').split('.')
  const n = BigInt((whole || '0') + part.slice(0, FINE).padEnd(FINE, '0'))
  return text.startsWith('-') ? -n : n
}
/** Rounded half away from zero, like the database does */
function toPlaces(n: bigint, from: number, places: number) {
  const unit = TEN ** BigInt(from - places)
  const half = unit / TWO
  return Number(n < NONE ? -((-n + half) / unit) : (n + half) / unit) / 10 ** places
}

export const round = (value: Num, places = 2) => toPlaces(steps(value), FINE, places)
/** The sum, rounded once at the end */
export const add = (list: Num[], places = 2) =>
  toPlaces(
    list.reduce((sum, x) => sum + steps(x), NONE),
    FINE,
    places,
  )
/** What is left of an amount after the others are taken off */
export const minus = (from: Num, less: Num[], places = 2) =>
  toPlaces(
    less.reduce<bigint>((left, x) => left - steps(x), steps(from)),
    FINE,
    places,
  )
export const times = (a: Num, b: Num, places = 2) => toPlaces(steps(a) * steps(b), 2 * FINE, places)
/** A percentage of a value: 1.005 of 100 is right to the cent */
export const percentOf = (value: Num, pct: Num, places = 2) => toPlaces(steps(value) * steps(pct), 2 * FINE + 2, places)
