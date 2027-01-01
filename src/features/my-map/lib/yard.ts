// My MAP close-up: where the cargo stands in a yard that is too small for it. The rows come closer together, and what still
// has no room stands on top of each other, so that nothing of a shipment is left out.

/** Rows from the first to the last place of the yard, the length of a row in cells, and the length of a cell in metres */
const [ROWS, CELLS, CELL] = [5, 12, 3]

/** How many cells a piece takes, by its length in metres: 40 feet four, 20 feet two */
export const cellsOf = (long: number) => (long > 7 ? 4 : long > 3.4 ? 2 : 1)

/** Stacks of pieces of one length, `high` pieces each, the long ones first */
function stacksOf(cells: number[], high: number) {
  return [4, 2, 1].flatMap(long => {
    const same = cells.flatMap((c, i) => (c === long ? [i] : []))
    return Array.from({ length: Math.ceil(same.length / high) }, (_, n) => ({
      ...{ long, pieces: same.slice(n * high, (n + 1) * high) },
    }))
  })
}

/** The place of each piece: the middle on the ground, and the stack it belongs to, from below to the top */
export function yardPlan(cells: number[], ground: number[][]) {
  const [xs, zs] = [0, 2].map(k => ground.map(p => p[k]))
  const middle = (Math.min(...xs) + Math.max(...xs)) / 2
  const first = Math.min(...zs)
  const step = (Math.max(...zs) - first) / (ROWS - 1)
  for (let high = 1; ; high++) {
    const free = Array<number>(ROWS).fill(0)
    const at: { p: number[]; stack: number; cells: number }[] = []
    const fits = stacksOf(cells, high).every(({ long, pieces }, stack) => {
      // the emptiest row, so that the yard fills evenly
      const row = free.indexOf(Math.min(...free))
      if (free[row] + long > CELLS) return false
      const x = middle + (free[row] + long / 2 - CELLS / 2) * CELL
      free[row] += long
      pieces.forEach(i => (at[i] = { p: [x, ground[0][1], first + row * step], stack, cells: long }))
      return true
    })
    if (fits) return at
  }
}
/** The measures of a place with so many cells */
export const roomOfCells = (cells: number) => [cells * CELL - 0.2, 3, 2.44]
