// The server converter for big and old spreadsheets.
import type { Db } from '@/infra/supabase/types'
import { parseCsv } from '../lib/ordersMapping'
import { downloadImportFile, removeImportFiles, uploadImportFile } from './imports'

interface Scope {
  supabase: Db
  company: string
  /** Shows how far it is */
  say: (text: string) => void
}

/** What the converter answers for an uploaded file; an error says why there are no rows. */
async function convert(supabase: Db, path: string) {
  const { data } = await supabase.auth.getSession()
  const res = await fetch('/api/xls2csv', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token || ''}` },
    body: JSON.stringify({ path }),
  }).catch(() => null)
  if (!res) return { error: 'The converter did not answer' }
  const said = (await res.json().catch(() => null)) ?? {}
  return res.ok ? said : { error: said.error || `The converter answered ${res.status}` }
}

/** Sends a big or old spreadsheet to the server converter and gets its rows back. */
export async function convertOnServer(
  f: File,
  ext: string,
  { supabase, company, say }: Scope,
): Promise<{ rows: string[][]; atLimit: boolean }> {
  if (typeof CompressionStream === 'undefined')
    throw new Error('This browser is too old to convert the file; save it as CSV instead')
  say(`Uploading ${(f.size / 1e6).toFixed(1)} MB…`)
  const gz = await new Response(f.stream().pipeThrough(new CompressionStream('gzip'))).blob()
  const path = `${company}/${crypto.randomUUID().replace(/-/g, '')}.${ext}.gz`
  const up = await uploadImportFile(supabase, path, gz)
  if (up.error) throw new Error(`Upload failed: ${up.error.message}`)
  say('Converting the spreadsheet on the server…')
  const j = await convert(supabase, path)
  if (j.error) {
    await removeImportFiles(supabase, [path])
    throw new Error(j.error)
  }
  say(`Reading ${Number(j.rows || 0).toLocaleString()} rows…`)
  const dl = await downloadImportFile(supabase, j.csv_path)
  await removeImportFiles(supabase, [j.csv_path])
  if (dl.error || !dl.data) throw new Error('The converted file could not be downloaded')
  const text = await new Response(dl.data.stream().pipeThrough(new DecompressionStream('gzip'))).text()
  return { rows: parseCsv(text), atLimit: !!j.at_row_limit }
}
