import { csvBlob, csvOf } from './csv'

/** Saves rows as a CSV file with today's day in its name, the headings and words of the app in the language of the screen. */
export async function downloadCsv(name: string, rows: Record<string, unknown>[]) {
  const { screenSpeaker } = await import('@/infra/i18n/speaker')
  const say = await screenSpeaker()
  const inLanguage = rows.map(row =>
    Object.fromEntries(Object.entries(row).map(([head, v]) => [say(head), typeof v === 'string' ? say(v) : v])),
  )
  const a = document.createElement('a')
  a.href = URL.createObjectURL(csvBlob(csvOf(inLanguage)))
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
