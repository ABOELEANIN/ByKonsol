// The nightly copy of the uploaded files to the owner's computer (scripts/files-copy/files-copy.ps1) asks here what there is.
// Read only: the answer is the list of files, each with a link that works for one hour. The key is made on that computer;
// the database keeps only its fingerprint and decides (public.fn_files_copy_list, public.fn_files_copy_done).
import { createClient } from 'npm:@supabase/supabase-js@2'

type File = { bucket: string; path: string }
const KEY = /^[0-9a-f]{64}$/
const LINK_SECONDS = 3600
const PER_CALL = 500
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
})
// Windows PowerShell reads an answer without a charset as Latin letters only
const answer = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8' } })

async function links(files: File[]) {
  const url = new Map<string, string>()
  for (const bucket of new Set(files.map(f => f.bucket))) {
    const paths = files.filter(f => f.bucket === bucket).map(f => f.path)
    for (let i = 0; i < paths.length; i += PER_CALL) {
      const { data, error } = await db.storage.from(bucket).createSignedUrls(paths.slice(i, i + PER_CALL), LINK_SECONDS)
      if (error) throw error
      for (const d of data) if (d.path && d.signedUrl) url.set(`${bucket}/${d.path}`, d.signedUrl)
    }
  }
  return files.map(f => ({ ...f, url: url.get(`${f.bucket}/${f.path}`) ?? null }))
}

Deno.serve(async req => {
  const body = req.method === 'POST' ? await req.json().catch(() => null) : null
  const key = String(body?.key ?? '')
  if (!KEY.test(key)) return answer({ ok: false }, 404)
  try {
    if (body.done) {
      const { data, error } = await db.rpc('fn_files_copy_done', {
        p_key: key,
        p_files: Number(body.done.files),
        p_bytes: Number(body.done.bytes),
      })
      if (error) throw error
      return answer({ ok: data === true }, data === true ? 200 : 404)
    }
    const { data: files, error } = await db.rpc('fn_files_copy_list', { p_key: key })
    if (error) throw error
    return files ? answer({ ok: true, files: await links(files) }) : answer({ ok: false }, 404)
  } catch (e) {
    console.error('files copy:', e instanceof Error ? e.message : e)
    return answer({ ok: false }, 502)
  }
})
