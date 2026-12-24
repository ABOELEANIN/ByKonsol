// Names people create (departments, functions, ...) are translated in the database. This browser keeps a copy of them.
import type { Locale } from './messages'
import { SB_URL, SB_KEY } from './name-source'
import { addTranslation, type buildDict } from './lookup'
import { NAMES_KEY } from '@/infra/cache/privateKeys'

/** The key of the person who is signed in; null on the public pages, which then get interface words only. */
export async function signedInKey(): Promise<string | null> {
  if (!document.cookie.includes('-auth-token')) return null
  const { createClient } = await import('@/infra/supabase/client')
  const { data } = await createClient().auth.getSession()
  return data.session?.access_token ?? null
}

async function versionHeld(headers: Record<string, string>): Promise<number | null> {
  try {
    const r = await fetch(SB_URL + '/rest/v1/rpc/fn_name_translations_ver', { method: 'POST', body: '{}', headers })
    const n = r.ok ? Number(await r.json()) : NaN
    return Number.isFinite(n) ? n : null
  } catch {
    return null
  }
}

type Names = Record<string, string | null>[]
/** The names this browser holds in the language of the column */
function cachedNames(col: string): { version: number | null; own: boolean; rows: Names } | null {
  try {
    const c = JSON.parse(localStorage.getItem(NAMES_KEY) || 'null')
    if (c?.col !== col || !Array.isArray(c.rows)) return null
    return { version: typeof c.v === 'number' ? c.v : null, own: c.own === true, rows: c.rows }
  } catch {
    return null
  }
}

/** Keeps the names in this browser, in place of the older kind of copy. */
function keepNames(names: object) {
  try {
    localStorage.setItem(NAMES_KEY, JSON.stringify(names))
  } catch {}
  try {
    sessionStorage.removeItem('byk_names3')
  } catch {}
}

/** All translations of one language, 1,000 at a time; null when they cannot be read */
async function readNames(sel: string, headers: Record<string, string>) {
  let all: Record<string, string | null>[] = []
  for (let off = 0; off < 50000; off += 1000) {
    const r = await fetch(SB_URL + '/rest/v1/rpc/fn_name_translations_x?' + sel + 'order=en&limit=1000&offset=' + off, {
      method: 'POST',
      body: '{}',
      headers,
    })
    if (!r.ok) return null
    const rows = await r.json()
    if (!Array.isArray(rows)) return null
    all = all.concat(rows)
    if (rows.length < 1000) break
  }
  return all
}

/** All translations, when the database holds other ones than this browser; null when there is nothing newer to have */
async function newerNames(
  col: string,
  cached: ReturnType<typeof cachedNames>,
  publicKey: string,
  token: string | null,
) {
  const rpcHeaders = {
    apikey: publicKey,
    Authorization: 'Bearer ' + (token || publicKey),
    'Content-Type': 'application/json',
  }
  // the database says which version of the translations it holds: fetch them again only when that changed
  const v = await versionHeld(rpcHeaders)
  if (v !== null && cached?.version === v && cached.own === !!token) return null
  const rows = (await readNames('select=en,' + col + '&', rpcHeaders)) || (await readNames('', rpcHeaders))
  return rows && { v, rows }
}

/** Adds the translations of the database to the words: the copy of this browser at once, newer ones when they arrive. */
export async function addHeldNames(
  locale: Locale,
  words: ReturnType<typeof buildDict>,
  refresh: () => void,
  alive: () => boolean,
) {
  const col = locale === 'zh-CN' ? 'zh_cn' : locale
  const addNames = (rows: Record<string, string | null>[]) => {
    let added = 0
    for (const r of rows || []) {
      const t = r && r[col]
      if (!r || !r.en || !t) continue
      if (addTranslation(words, r.en, t, true)) added++
    }
    if (added) refresh()
  }
  const cached = cachedNames(col)
  if (cached) addNames(cached.rows)
  if (!SB_URL || !SB_KEY) return
  const token = await signedInKey().catch(() => null)
  const newer = await newerNames(col, cached, SB_KEY, token)
  if (!newer) return
  const mine = newer.rows.filter(r => r && r.en && r[col]).map(r => ({ en: r.en, [col]: r[col] }))
  keepNames({ v: newer.v, col, own: !!token, rows: mine })
  if (alive()) addNames(mine)
}
