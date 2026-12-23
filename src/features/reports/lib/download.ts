import { csvBlob, csvOf } from '@/shared/lib/csv'

/** Saves rows as a CSV file with today's day in its name. */
export function downloadCsv(name: string, rows: Record<string, unknown>[]) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(csvBlob(csvOf(rows)))
  a.download = `${name}-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(a.href)
}
