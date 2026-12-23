// The two places of the copy: Supabase storage, and a folder in Google Drive that only this program can see (scope drive.file).

async function ask(url, options, what) {
  for (let turn = 1; ; turn++) {
    const res = await fetch(url, { ...options, signal: AbortSignal.timeout(120_000) }).catch(e => ({
      ok: false,
      status: 0,
      text: async () => e.message,
    }))
    if (res.ok) return res
    // busy or not reachable: wait 2, 4 and 8 seconds. The answer of a service may hold names, so only its number is told.
    if (turn > 3 || (res.status && res.status !== 429 && res.status < 500))
      throw new Error(`${what}: ${res.status || 'no answer'}`)
    await new Promise(done => setTimeout(done, 1000 * 2 ** turn))
  }
}
const bytes = async res => Buffer.from(await res.arrayBuffer())
const pathOf = f => `${f.bucket}/${f.path.split('/').map(encodeURIComponent).join('/')}`
const PAGE = 1000

export function supabaseStore({ url, serviceKey }) {
  const headers = { authorization: `Bearer ${serviceKey}`, apikey: serviceKey }
  const json = { ...headers, 'content-type': 'application/json' }
  async function folder(bucket, prefix) {
    const files = []
    for (let offset = 0; ; offset += PAGE) {
      const body = JSON.stringify({ prefix, limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } })
      const rows = await (
        await ask(`${url}/storage/v1/object/list/${bucket}`, { method: 'POST', headers: json, body }, 'List of files')
      ).json()
      for (const r of rows) {
        const path = prefix ? `${prefix}/${r.name}` : r.name
        if (r.id === null) files.push(...(await folder(bucket, path)))
        else
          files.push({
            bucket,
            path,
            version: `${r.id} ${r.updated_at}`,
            type: r.metadata?.mimetype ?? 'application/octet-stream',
          })
      }
      if (rows.length < PAGE) return files
    }
  }
  return {
    async list() {
      const buckets = await (await ask(`${url}/storage/v1/bucket`, { headers }, 'List of buckets')).json()
      const files = []
      for (const b of buckets) files.push(...(await folder(b.id, '')))
      return files
    },
    get: async f => bytes(await ask(`${url}/storage/v1/object/${pathOf(f)}`, { headers }, 'Read of a file')),
    async put(f, data) {
      await ask(
        `${url}/storage/v1/object/${pathOf(f)}`,
        { method: 'POST', headers: { ...headers, 'content-type': f.type }, body: data },
        'Write of a file',
      )
    },
  }
}

const DRIVE = 'https://www.googleapis.com'
const FOLDER = 'application/vnd.google-apps.folder'

export async function driveStore({ clientId, clientSecret, refreshToken, folder = 'ByKonsol files copy' }) {
  const form = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  })
  const { access_token: token } = await (
    await ask('https://oauth2.googleapis.com/token', { method: 'POST', body: form }, 'Sign-in at Google')
  ).json()
  const headers = { authorization: `Bearer ${token}` }
  const json = { ...headers, 'content-type': 'application/json' }
  async function search(q) {
    const found = []
    let page = ''
    do {
      const params = new URLSearchParams({
        q,
        fields: 'nextPageToken,files(id,name)',
        pageSize: String(PAGE),
        ...(page && { pageToken: page }),
      })
      const answer = await (await ask(`${DRIVE}/drive/v3/files?${params}`, { headers }, 'List of copies')).json()
      found.push(...answer.files)
      page = answer.nextPageToken
    } while (page)
    return found
  }
  async function make(meta) {
    const res = await ask(
      `${DRIVE}/drive/v3/files?fields=id`,
      { method: 'POST', headers: json, body: JSON.stringify(meta) },
      'New file in Drive',
    )
    return (await res.json()).id
  }
  const [home] = await search(`name = '${folder}' and mimeType = '${FOLDER}' and trashed = false`)
  const parent = home?.id ?? (await make({ name: folder, mimeType: FOLDER }))
  return {
    list: () => search(`'${parent}' in parents and trashed = false`),
    get: async id => bytes(await ask(`${DRIVE}/drive/v3/files/${id}?alt=media`, { headers }, 'Read of a copy')),
    async put(name, data) {
      // the file gets its name last: a night that is cut off leaves nothing that looks like a copy
      const id = await make({ name: 'unfinished', parents: [parent] })
      await ask(
        `${DRIVE}/upload/drive/v3/files/${id}?uploadType=media`,
        { method: 'PATCH', headers: { ...headers, 'content-type': 'application/octet-stream' }, body: data },
        'Write of a copy',
      )
      await ask(
        `${DRIVE}/drive/v3/files/${id}`,
        { method: 'PATCH', headers: json, body: JSON.stringify({ name }) },
        'Name of a copy',
      )
      return id
    },
    async remove(id) {
      await ask(`${DRIVE}/drive/v3/files/${id}`, { method: 'DELETE', headers }, 'Removal of an old copy')
    },
  }
}
