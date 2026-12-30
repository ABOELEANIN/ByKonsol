// node scripts/files-copy/restore.mjs <folder of the copy>: puts the files of the copy (files-copy.py of the backup repository) back into Supabase.
// The settings SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY come from the environment. Restore the database first, so that the
// buckets are there. A file that is already there stays as it is, so a restore that was cut off can be started again.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export async function restore({ folder, url, serviceKey }) {
  const list = JSON.parse((await readFile(path.join(folder, 'list.json'), 'utf8')).replace(/^\uFEFF/, ''))
  const files = [list.files].flat()
  // looks at all of them before the first one is sent
  const read = async f => {
    const data = await readFile(path.join(folder, 'current', ...f.place.split(/[\\/]/)))
    if (createHash('sha256').update(data).digest('hex') !== f.sha256.toLowerCase())
      throw new Error(`${f.bucket}/${f.path} is not what was copied`)
    return data
  }
  for (const f of files) await read(f)
  let sent = 0
  for (const f of files) {
    const res = await fetch(
      `${url}/storage/v1/object/${f.bucket}/${f.path.split('/').map(encodeURIComponent).join('/')}`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
          'content-type': f.type || 'application/octet-stream',
        },
        body: await read(f),
      },
    )
    if (res.ok) sent++
    else if (!/Duplicate/.test(await res.text())) throw new Error(`${f.bucket}/${f.path}: ${res.status}`)
  }
  return `Put back: ${sent} files, ${files.length - sent} were there already (copy of ${list.made})`
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: serviceKey } = process.env
  const folder = process.argv[2]
  try {
    if (!folder || !url || !serviceKey)
      throw new Error('Name the folder, and set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY')
    console.log(await restore({ folder, url, serviceKey }))
  } catch (e) {
    console.error(e.message)
    process.exitCode = 1
  }
}
