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

/** The byte-order mark makes Excel read Arabic correctly. */
export const csvBlob = (csv: string) => new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
