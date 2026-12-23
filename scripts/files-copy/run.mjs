// node scripts/files-copy/run.mjs copy | check | restore <new empty folder> | restore-to-supabase
// copy: tonight's copy. check: reads every copy back and compares it, writes nothing. The settings come from the environment.
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { copyFiles, keyOf, restoreFiles } from './copy.mjs'
import { driveStore, supabaseStore } from './stores.mjs'

function setting(name) {
  const value = process.env[name]
  if (!value) throw new Error(`${name} is missing`)
  return value
}
const supabase = () => supabaseStore({ url: setting('SUPABASE_URL'), serviceKey: setting('SUPABASE_SERVICE_ROLE_KEY') })
const size = n => `${(n / 1_048_576).toFixed(1)} MB`

async function main([what, folder]) {
  const key = keyOf(setting('FILES_COPY_PASSPHRASE'))
  const to = await driveStore({
    clientId: setting('GOOGLE_CLIENT_ID'),
    clientSecret: setting('GOOGLE_CLIENT_SECRET'),
    refreshToken: setting('GOOGLE_REFRESH_TOKEN'),
  })
  if (what === 'copy') {
    const r = await copyFiles({ from: supabase(), to, key })
    return `Copied: ${r.added} new, ${r.files} files in all (${size(r.bytes)}), ${r.removed} old copies removed`
  }
  const save = {
    check: () => async () => {},
    restore() {
      if (!folder) throw new Error('Name a new empty folder')
      const root = path.resolve(folder)
      return async (f, data) => {
        const target = path.join(root, f.bucket, f.path)
        if (!target.startsWith(root + path.sep)) throw new Error('A file wants to go outside the folder')
        await mkdir(path.dirname(target), { recursive: true })
        await writeFile(target, data, { flag: 'wx' })
      }
    },
    // a file that is already there stays as it is, so a restore that was cut off can simply be started again
    async 'restore-to-supabase'() {
      const store = supabase()
      const there = new Set((await store.list()).map(f => `${f.bucket}/${f.path}`))
      return async (f, data) => {
        if (!there.has(`${f.bucket}/${f.path}`)) await store.put(f, data)
      }
    },
  }[what]
  if (!save) throw new Error('Say copy, check, restore <folder> or restore-to-supabase')
  const r = await restoreFiles({ to, key, save: await save() })
  return `${what === 'check' ? 'Read back' : 'Restored'}: ${r.files} files (${size(r.bytes)}) of ${r.made}`
}

try {
  console.log(await main(process.argv.slice(2)))
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
}
