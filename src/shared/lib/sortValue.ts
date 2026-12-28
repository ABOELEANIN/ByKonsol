// How two cells of a column compare: as dates, as amounts, or as words. It works with what a person reads in the cell.

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** 28/12/2026 or 12/28/2026: the order in which this browser writes a date */
function dayComesFirst(): boolean {
  const parts = new Date(2026, 11, 28).toLocaleDateString().split(/\D+/).filter(Boolean)
  return parts.indexOf('28') < parts.indexOf('12')
}

/** 14:05, 14:05:30 and 2:05 pm behind a date, in milliseconds; 0 without a time, null when it is something else */
function timeIn(rest: string): number | null {
  if (!rest.trim()) return 0
  const clock = rest.replace(/^[,\sT]{1,3}/, '')
  const half = /[ap]m$/i.exec(clock)?.[0].toLowerCase()
  const parts = (half ? clock.slice(0, -2) : clock).trim().split(':')
  if (clock === rest || ![2, 3].includes(parts.length) || !parts.every(p => /^\d{1,2}$/.test(p))) return null
  const [h, min, sec = 0] = parts.map(Number)
  const hour = half ? (h % 12) + (half === 'pm' ? 12 : 0) : h
  return ((hour * 60 + min) * 60 + sec) * 1000
}

/** 28 Dec 2026, Dec 28, 2026, 28/12/2026 and 2026-12-28, each with or without a time; null when it is no date */
export function dateIn(v: string): number | null {
  const at = (y: string, month: number, d: string, rest: string) => {
    const time = timeIn(rest)
    return time === null || month < 0 || month > 11 ? null : Date.UTC(Number(y), month, Number(d)) + time
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})(.*)$/.exec(v)
  if (iso) return at(iso[1], Number(iso[2]) - 1, iso[3], iso[4])
  const month = (word: string) => MONTHS.indexOf(word.slice(0, 3).toLowerCase())
  const dayWord = /^(\d{1,2}) ([a-z]{3,9})\.? (\d{4})(.*)$/i.exec(v)
  if (dayWord) return at(dayWord[3], month(dayWord[2]), dayWord[1], dayWord[4])
  const wordDay = /^([a-z]{3,9})\.? (\d{1,2}), (\d{4})(.*)$/i.exec(v)
  if (wordDay) return at(wordDay[3], month(wordDay[1]), wordDay[2], wordDay[4])
  const plain = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})(.*)$/.exec(v)
  if (!plain) return null
  const [d, m] = dayComesFirst() ? [plain[1], plain[2]] : [plain[2], plain[1]]
  return at(plain[3], Number(m) - 1, d, plain[4])
}

/** 1,234.50 as 1234.50; what is no amount stays as it is */
export function plainAmount(v: string): string {
  const [whole, ...decimals] = v.split('.')
  const [first, ...groups] = whole.split(',')
  const fits =
    groups.length > 0 &&
    decimals.length < 2 &&
    /^-?\d{1,3}$/.test(first) &&
    groups.every(g => /^\d{3}$/.test(g)) &&
    decimals.every(d => /^\d+$/.test(d))
  return fits ? v.replaceAll(',', '') : v
}

/** The number in a cell, or null. A code with a zero in front (007) and a number too long to be exact stay words. */
export function numberIn(v: string): number | null {
  const plain = plainAmount(v)
  if (!/^-?[\d.]{1,15}$/.test(plain) || /^-?0\d/.test(plain)) return null
  const n = Number(plain)
  return Number.isFinite(n) ? n : null
}

/** A number with its unit or currency: USD 1,234.50, €5, 12 %, 5 orders. PO-10 and DE200 are codes, not amounts. */
function amountIn(v: string): number | null {
  const plain = v.replace(/^[^\d\s-]{1,4}\s/, '').replace(/^\p{Sc}/u, '')
  const amount = /^-?\d[\d.,]{0,20}/.exec(plain)?.[0]
  if (!amount) return null
  const unit = plain.slice(amount.length).trim()
  return unit.length <= 12 && !/[\d\s]/.test(unit) ? numberIn(amount) : null
}

const isEmpty = (v: string) => v === '' || v === '—' || v === '-'

const by = (read: (v: string) => number | null, a: string, b: string) => {
  const [x, y] = [read(a), read(b)]
  return x === null || y === null ? null : x - y
}

function compared(a: string, b: string): number {
  return (
    by(numberIn, a, b) ?? by(dateIn, a, b) ?? by(amountIn, a, b) ?? a.localeCompare(b, undefined, { numeric: true })
  )
}

/** For a sort: empty cells come last in both directions. */
export function inOrder(a: string, b: string, down: boolean): number {
  if (isEmpty(a) || isEmpty(b)) return Number(isEmpty(a)) - Number(isEmpty(b))
  return down ? compared(b, a) : compared(a, b)
}
