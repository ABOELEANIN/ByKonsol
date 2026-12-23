// A second, encrypted copy of the uploaded files, outside Supabase (docs/engineering/DISASTER_RECOVERY.md).
// Every file is encrypted on its own and written once; a list per night says which copy belongs to which file. So a night
// carries only what is new, and the store never sees a name or a content. `from` and `to` are the two places (stores.mjs).
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scryptSync } from 'node:crypto'

const KEEP_DAYS = 30
const DAY = 86_400_000
const LIST = 'list-'

const digest = data => createHash('sha256').update(data).digest('hex')

/** The passphrase is the only thing between a stranger and the files. */
export function keyOf(passphrase) {
  if ((passphrase ?? '').length < 24) throw new Error('The passphrase needs 24 characters or more')
  return scryptSync(passphrase, 'bykonsol-files-copy', 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 2 ** 28 })
}

/** 12 bytes of chance, 16 bytes of seal, then the content. The name is sealed too, so two copies cannot be exchanged. */
export function lock(key, name, data) {
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, nonce).setAAD(Buffer.from(name))
  const body = Buffer.concat([cipher.update(data), cipher.final()])
  return Buffer.concat([nonce, cipher.getAuthTag(), body])
}

export function unlock(key, name, sealed) {
  const decipher = createDecipheriv('aes-256-gcm', key, sealed.subarray(0, 12), { authTagLength: 16 })
  decipher.setAAD(Buffer.from(name)).setAuthTag(sealed.subarray(12, 28))
  return Buffer.concat([decipher.update(sealed.subarray(28)), decipher.final()])
}

// A file that is replaced under the same name gets a new copy: its version is in the name.
const copyName = (key, f) =>
  `file-${createHmac('sha256', key)
    .update(JSON.stringify([f.bucket, f.path, f.version]))
    .digest('hex')}`

async function readList(key, to, entry) {
  return JSON.parse(unlock(key, entry.name, await to.get(entry.id)).toString())
}

const byNewest = (a, b) => (a.name < b.name ? 1 : -1)

/** One night. Answers what it did; throws when a copy does not read back as it was written. */
export async function copyFiles({ from, to, key, now = new Date() }) {
  const there = await to.list()
  const lists = there.filter(e => e.name.startsWith(LIST)).sort(byNewest)
  // another passphrase than last night: stop, or the older copies would be thrown away as unknown
  const before = lists[0] ? await readList(key, to, lists[0]) : { files: [] }
  const known = new Map(before.files.map(f => [f.copy, f]))
  const names = new Set(there.map(e => e.name))
  const files = []
  let added = 0
  for (const f of await from.list()) {
    const copy = copyName(key, f)
    const old = known.get(copy)
    if (old && names.has(copy)) {
      files.push(old)
      continue
    }
    const data = await from.get(f)
    const sha256 = digest(data)
    const id = await to.put(copy, lock(key, copy, data))
    if (digest(unlock(key, copy, await to.get(id))) !== sha256)
      throw new Error('A copy does not read back as it was written')
    files.push({ ...f, copy, sha256, size: data.length })
    added++
  }
  if (!files.length && before.files.length)
    throw new Error('Supabase shows no files at all, last night there were some. Nothing was changed')
  const name = `${LIST}${now.toISOString().replace(/[:.]/g, '-')}`
  await to.put(name, lock(key, name, Buffer.from(JSON.stringify({ made: now.toISOString(), files }))))
  const removed = await tidy({ to, key, there, lists, files, now })
  return { files: files.length, bytes: files.reduce((sum, f) => sum + f.size, 0), added, removed }
}

// Lists older than 30 days go, and then the copies that no list names any more. A deleted file so stays for 30 days.
async function tidy({ to, key, there, lists, files, now }) {
  const old = e =>
    now - new Date(e.name.slice(LIST.length).replace(/T(\d+)-(\d+)-(\d+)-(\d+)Z/, 'T$1:$2:$3.$4Z')) > KEEP_DAYS * DAY
  const needed = new Set(files.map(f => f.copy))
  for (const e of lists.filter(e => !old(e))) for (const f of (await readList(key, to, e)).files) needed.add(f.copy)
  const gone = [...lists.filter(old), ...there.filter(e => e.name.startsWith('file-') && !needed.has(e.name))]
  for (const e of gone) await to.remove(e.id)
  return gone.length
}

/** Every file of the newest list (or of the newest one up to `until`) goes to `save(file, content)`, compared with its fingerprint. */
export async function restoreFiles({ to, key, save, until }) {
  const there = await to.list()
  const lists = there
    .filter(e => e.name.startsWith(LIST) && (!until || e.name.slice(LIST.length) <= until))
    .sort(byNewest)
  if (!lists.length) throw new Error('There is no copy to restore')
  const list = await readList(key, to, lists[0])
  const ids = new Map(there.map(e => [e.name, e.id]))
  for (const f of list.files) {
    if (!ids.has(f.copy)) throw new Error(`The copy of ${f.bucket}/${f.path} is missing`)
    const data = unlock(key, f.copy, await to.get(ids.get(f.copy)))
    if (digest(data) !== f.sha256) throw new Error(`${f.bucket}/${f.path} is not what was copied`)
    await save(f, data)
  }
  return { made: list.made, files: list.files.length, bytes: list.files.reduce((sum, f) => sum + f.size, 0) }
}
