// One way to write CSV files, for Excel and other spreadsheets.

/** One value. A text that a spreadsheet would run as a formula gets an apostrophe; -12.5 is a number and stays one. */
export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return ''
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v)
  const safe = typeof v !== 'number' && /^[=+\-@\t]/.test(s) ? `'${s}` : s
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

/** Rows of values, the names of all their fields on the first line. */
export function csvOf(rows: Record<string, unknown>[]): string {
  const cols = [...new Set(rows.flatMap(r => Object.keys(r)))]
  return [cols.map(csvCell).join(','), ...rows.map(r => cols.map(c => csvCell(r[c])).join(','))].join('\r\n')
}

/** The rows of a CSV text (RFC 4180: quotes, separators and line breaks inside quotes). */
export function readCsv(text: string, sep = ','): string[][] {
  const rows = [['']]
  const add = (words: string) => {
    const row = rows[rows.length - 1]
    row[row.length - 1] += words
  }
  const cells = (line: string) =>
    line.split(sep).forEach((cell, i) => {
      if (i) rows[rows.length - 1].push('')
      add(cell)
    })
  // every second part stands between quotes and counts as it is
  text.split('"').forEach((part, i, all) => {
    if (i % 2) return add(part)
    // nothing between two quotes: a quote in the words
    if (!part && i > 0 && i < all.length - 1) return add('"')
    part.split(/\r\n|\r|\n/).forEach((line, l) => {
      if (l) rows.push([''])
      cells(line)
    })
  })
  const last = rows[rows.length - 1]
  // nothing after the last line break is no row
  return last.length > 1 || last[0] ? rows : rows.slice(0, -1)
}

/** The byte-order mark makes Excel read Arabic correctly. */
export const csvBlob = (csv: string) => new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
