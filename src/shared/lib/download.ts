import { csvBlob, csvOf } from './csv'

/** Saves rows as a CSV file with today's day in its name. */
export function downloadCsv(name: string, rows: Record<string, unknown>[]) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(csvBlob(csvOf(rows)))
  a.download = `${name}-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(a.href)
}

/** Saves a file that was made in the browser. */
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
