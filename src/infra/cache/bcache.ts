/*
 * Browser preload cache (owner 16 Dec 2026, option B).
 * After sign-in the browser copies a few lists into IndexedDB, then answers some read-only RPCs locally:
 *   mdx_lookup for CUR, CNT, UOM, INC, PRT  (pickers that search on every key press)
 *   fn_master_uoms, fn_master_incoterms, fn_partner_list_v2 (own company)
 *   fn_order_item_search, fn_bom_item_search      (item pickers, own company)
 *   fn_unlocode_search, fn_hs_search              (port and HS pickers; lists loaded behind the page, 21 Dec)
 * Every copy is fetched AS THE USER through the same database checks the screens use, and is kept per
 * user + company + role + act-as (+ language for items). public.fn_cache_versions() says who the user is
 * now and which lists changed; anything changed is fetched again before a local answer is given.
 * If anything is missing or fails, the call simply goes to the database as before.
 * 20 Dec 2026 (owner "fix all 4"): page settings (modules, features, side menu, table layouts) are kept too and shown
 * at once, then checked against the 'settings' version; signing out keeps only the shared reference lists and settings
 * (partners, items and the partner list are removed); fn_my_profile is shared like the other "who am I" answers.
 * 21 Dec 2026 (owner "utilize the maximum browser memory"): ports and HS codes are kept and searched locally.
 * 23 Dec 2026 (owner's engineering programme): signing out removes everything that belongs to an organization (see KEEP_RE).
 * 23 Dec 2026 (owner "the app started to be very slow"): the lists load ONE AT A TIME, over all open tabs together.
 * Six at once kept the database so busy that pages opened meanwhile waited many seconds.
 */
import { lastClear } from '@/infra/cache/lastSeen'
import { clearMapData } from '@/infra/cache/mapAnswers'
import { clearPrivateKeys } from '@/infra/cache/privateKeys'

type Me = {
  ctx: string
  uid: string
  tenant: string | null
  tenant_org?: string | null
  item_company: string | null
  all: boolean
  v: Record<string, number>
}
type Entry = { ver: number; data: unknown }
/** JSON as the database sends it */
type Json = string | number | boolean | null | Json[] | { [k: string]: Json }
/** arguments of a database function call */
type Args = Record<string, unknown> | undefined
type RpcAnswer = { data: unknown; error: unknown; count?: number | null; status?: number; statusText?: string }
type RawRpc = (fn: string, args?: Args, opts?: unknown) => PromiseLike<RpcAnswer>
type Session = { data?: { session?: { user?: { id?: string } } | null }; error?: unknown } | null
/** the parts of the Supabase client this file patches */
type Patchable = {
  rpc: RawRpc
  rest?: { fetch?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response> }
  auth?: { getSession?: () => Promise<Session>; onAuthStateChange?: (f: (ev: string) => void) => unknown }
  __bykCache?: boolean
}
// cached list shapes (see the fn_cache_* functions)
type MdxRow = [string, Json]
type MdxData = { key_col: string | null; rows: MdxRow[] }
// items row: [code, desc, desc_ar, uom, hs, type, status, barcode, names, kind, is_manufacturable, has_recipe]
type ItemRow = [string, string, string, string, string, string, string, string, Json, string, boolean, boolean]
// ports row: [code, name, country, country_name, seaport, airport, dryport]
type PortRow = [string, string, string, string, boolean, boolean, boolean, string?]
// HS row: [code, description]
type HsRow = [string, string]
const str = (v: unknown) => (v == null ? '' : String(v))

const DB = 'byk-cache',
  STORE = 'kv',
  META = '__meta'
const RECHECK_MS = 60_000 // re-ask the versions at most once a minute before a local answer
const FAIL_MS = 10 * 60_000 // after a list fails to load, wait 10 minutes before asking for it again (20 Dec: stops repeat heavy calls)
const FAIL_KEY = 'byk-cache-fail'
// localStorage: a list that failed in one tab is not asked for again by the next tab
function failGet(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(FAIL_KEY) || '{}') || {}
  } catch {
    return {}
  }
}
function failSet(k: string, t: number | null) {
  try {
    const f = failGet()
    if (t == null) delete f[k]
    else f[k] = t
    localStorage.setItem(FAIL_KEY, JSON.stringify(f))
  } catch {}
}
const WRITE_RE =
  /(save|create|upsert|insert|update|delete|remove|import|merge|approve|decide|new_version|_start|_stop|cancel|restore|set_|_set)/i
/** Changes whose names say it at the end or as a whole word: "fn_upgrade_request" changes, "fn_upgrade_requests" reads. */
const WRITE_WORD_RE =
  /_(add|assign|build|close|disconnect|discard|join|link|make|paste|post|publish|reject|reorder|request|reset|reverse|submit|unassign|unlink|verify)(_|$)|^fn_recipe_status$/i
/** True for a database function that changes something: what this browser has kept is read again after it. */
export const isWrite = (fn: string) => WRITE_RE.test(fn) || WRITE_WORD_RE.test(fn)
const changesData = (fn: string) => isWrite(fn) && !fn.startsWith('fn_cache_')

let rawRpc: RawRpc | null = null
let clientRef: Patchable | null = null
let me: Me | null = null
let lang = 'en'
const mem = new Map<string, Entry | SetEntry>()
let checkedAt = 0
let dirty = false
let syncing: Promise<boolean> | null = null
const listeners = new Set<(p: { busy: boolean; done: number; total: number; first: boolean }) => void>()

/* ---------- IndexedDB (tiny wrapper) ---------- */
function idb(): Promise<IDBDatabase | null> {
  return new Promise(res => {
    try {
      const r = indexedDB.open(DB, 1)
      r.onupgradeneeded = () => r.result.createObjectStore(STORE)
      r.onsuccess = () => res(r.result)
      r.onerror = () => res(null)
    } catch {
      res(null)
    }
  })
}
async function idbDo<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest | void): Promise<T | undefined> {
  const db = await idb()
  if (!db) return undefined
  return new Promise(res => {
    try {
      const tx = db.transaction(STORE, mode)
      const rq = f(tx.objectStore(STORE))
      tx.oncomplete = () => {
        res(rq ? (rq as IDBRequest).result : undefined)
        db.close()
      }
      tx.onerror = tx.onabort = () => {
        res(undefined)
        db.close()
      }
    } catch {
      res(undefined)
    }
  })
}
const idbGet = <T = unknown>(k: string) => idbDo<T>('readonly', s => s.get(k))
const idbPut = (k: string, v: unknown) =>
  idbDo('readwrite', s => {
    s.put(v, k)
  })
const idbClear = () =>
  idbDo('readwrite', s => {
    s.clear()
  })
const idbDel = (k: string) =>
  idbDo('readwrite', s => {
    s.delete(k)
  })
const idbKeys = () => idbDo<IDBValidKey[]>('readonly', s => s.getAllKeys())
// Kept after sign-out: only what is the same for every organization (reference lists, ports, HS codes) and which menu entries
// to show. Partners, items and table layouts belong to an organization and go. Add nothing here that names one.
const KEEP_RE = /^(__meta$|mdx:(CUR|CNT|UOM|INC)$|master:|set:rpc:|ports$|hs$)/

/* ---------- lists ---------- */
// bg: loaded after the others without the "preparing" screen (big lists the first pages do not need)
type ListDef = { key: string; ver: (m: Me) => number | undefined; load: () => Promise<unknown>; bg?: boolean }
const MDX = ['CUR', 'CNT', 'UOM', 'INC']
function lists(m: Me): ListDef[] {
  const out: ListDef[] = MDX.map(c => ({
    key: 'mdx:' + c,
    ver: x => x.v['mdx:' + c],
    load: () => call('fn_cache_mdx', { p_code: c }),
  }))
  out.push({ key: 'master:uoms', ver: x => x.v['mdx:UOM'], load: () => call('fn_master_uoms') })
  out.push({ key: 'master:incoterms', ver: x => x.v['mdx:INC'], load: () => call('fn_master_incoterms') })
  const pk = m.all ? 'partners:ANY' : Object.keys(m.v).find(k => k.startsWith('partners:') && k !== 'partners:ANY')
  if (pk) {
    out.push({ key: 'partners', ver: x => x.v[pk], load: () => call('fn_partner_list_v2') })
    out.push({ key: 'mdx:PRT', ver: x => x.v[pk], load: () => call('fn_cache_mdx', { p_code: 'PRT' }) })
  }
  out.push({ key: 'ports', ver: x => x.v['mdx:UNL'], load: () => call('fn_cache_ports'), bg: true })
  out.push({ key: 'hs', ver: x => x.v['mdx:HSC'], load: () => call('fn_cache_hs'), bg: true })
  if (m.item_company)
    out.push({
      key: 'items:' + lang,
      ver: x => x.v['items:' + x.item_company],
      load: () => call('fn_cache_items', { p_lang: lang }),
    })
  return out
}
async function call<T = unknown>(fn: string, args?: Args): Promise<T> {
  if (!rawRpc) throw new Error('no client')
  const { data, error } = await rawRpc(fn, args)
  if (error) throw error
  return data as T
}

/* ---------- sync ---------- */
const bgBusy = new Set<string>()
function emit(p: { busy: boolean; done: number; total: number; first: boolean }) {
  listeners.forEach(f => {
    try {
      f(p)
    } catch {}
  })
}
export function onProgress(f: (p: { busy: boolean; done: number; total: number; first: boolean }) => void) {
  listeners.add(f)
  return () => {
    listeners.delete(f)
  }
}

/** Sign-out (and no session): forget everything of the organization and the person, keep the lists in KEEP_RE. */
export async function clearCache() {
  shared.clear()
  clearPrivateKeys()
  await Promise.all([lastClear(), clearMapData()])
  me = null
  checkedAt = 0
  try {
    localStorage.removeItem(FAIL_KEY)
  } catch {}
  for (const k of Array.from(mem.keys())) if (!KEEP_RE.test(k)) mem.delete(k)
  const ks = (await idbKeys()) || []
  for (const k of ks) if (typeof k === 'string' && !KEEP_RE.test(k)) await idbDel(k)
}

/* ---------- page settings (show the kept copy at once, refresh behind) ---------- */
type SetEntry = { ver: number | null; uid: string; ctx: string | null; data: unknown }
const setBusy = new Map<string, Promise<unknown>>()
let changes = 0 // how often something was written: an answer asked for before a change is not kept after it
let clearing: Promise<void> = Promise.resolve() // a page setting is read only after the old copies are gone
async function sessionUid(): Promise<string | null> {
  try {
    const r = await clientRef?.auth?.getSession?.()
    return r?.data?.session?.user?.id || null
  } catch {
    return null
  }
}
async function clearSettings() {
  for (const k of Array.from(mem.keys())) if (k.startsWith('set:')) mem.delete(k)
  const ks = (await idbKeys()) || []
  for (const k of ks) if (typeof k === 'string' && k.startsWith('set:')) await idbDel(k)
}
function setRefresh(key: string, uid: string, load: () => Promise<{ ok: boolean; data: unknown }>): Promise<unknown> {
  const busy = setBusy.get(key)
  if (busy) return busy
  const before = changes
  const p = (async () => {
    const r = await load()
    if (r.ok && before === changes) {
      const e: SetEntry = { ver: me?.v?.['settings'] ?? null, uid, ctx: me?.ctx ?? null, data: r.data }
      mem.set(key, e)
      await idbPut(key, e)
    }
    return r.data
  })().finally(() => setBusy.get(key) === p && setBusy.delete(key))
  setBusy.set(key, p)
  return p
}
const isMine = (e: SetEntry, uid: string) => e.uid === uid && (me?.uid !== uid || e.ctx == null || e.ctx === me.ctx)
/** answer from the kept copy when it belongs to this person (and context), otherwise wait for the database */
async function setGet(
  key: string,
  load: () => Promise<{ ok: boolean; data: unknown }>,
): Promise<{ hit: boolean; data: unknown }> {
  const uid = await sessionUid()
  await clearing
  if (!uid) return { hit: false, data: (await load()).data }
  const e = (mem.get(key) as SetEntry | undefined) ?? (await idbGet<SetEntry>(key))
  if (e) mem.set(key, e)
  if (e && isMine(e, uid)) {
    const current = () => e.ver !== undefined && me?.uid === uid && me.v?.['settings'] === e.ver
    // version unknown yet or changed: answer now, refresh behind (the next page gets the new copy)
    if (!current())
      sync()
        .then(() => (current() ? null : setRefresh(key, uid, load)))
        .catch(() => {})
    return { hit: true, data: e.data }
  }
  return { hit: false, data: await setRefresh(key, uid, load) }
}

/** Run f while no other list is loading, in this tab or another one (browsers without Web Locks: this tab only). */
let turn: Promise<unknown> = Promise.resolve()
function oneAtATime(f: () => Promise<void>): Promise<void> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks
  if (locks) return locks.request('byk-cache-load', f).then(() => {})
  const p = turn.then(f, f)
  turn = p.catch(() => {})
  return p
}

/** Everything kept belongs to one person in one context: for another one it is taken away. */
async function keepFor(m: Me) {
  const meta = await idbGet<{ ctx: string; uid: string }>(META)
  if (meta && meta.ctx === m.ctx && meta.uid === m.uid) return
  mem.clear()
  await idbClear()
  // another person, organization, role or set of rights: the last-seen pages and the map copies were made with the old ones
  await Promise.all([lastClear(), clearMapData()])
  await idbPut(META, { ctx: m.ctx, uid: m.uid })
}

/** The lists that are missing or old, without those that failed a moment ago. */
async function outdated(defs: ListDef[], m: Me): Promise<ListDef[]> {
  const failed = failGet(),
    now = Date.now()
  const need: ListDef[] = []
  for (const d of defs) {
    if (failed[d.key] && now - failed[d.key] < FAIL_MS) continue
    const e = mem.get(d.key) ?? (await idbGet<Entry>(d.key))
    if (e) mem.set(d.key, e)
    if (e?.ver !== (d.ver(m) ?? 0) || !e) need.push(d)
  }
  return need
}

/** What another tab loaded while this one waited for its turn. */
async function loadedElsewhere(key: string, want: Entry['ver'], m: Me): Promise<Entry | null> {
  const kept = await idbGet<Entry>(key)
  const owner = await idbGet<{ ctx: string; uid: string }>(META)
  return kept?.ver === want && owner?.ctx === m.ctx && owner.uid === m.uid ? kept : null
}
async function fetchList(d: ListDef, m: Me) {
  const want = d.ver(m) ?? 0
  try {
    const kept = await loadedElsewhere(d.key, want, m)
    if (kept) {
      mem.set(d.key, kept)
      return
    }
    // or it failed there
    if (Date.now() - (failGet()[d.key] ?? 0) < FAIL_MS) return
    const e = { ver: want, data: await d.load() }
    mem.set(d.key, e)
    await idbPut(d.key, e)
    failSet(d.key, null)
  } catch {
    mem.delete(d.key)
    failSet(d.key, Date.now())
  }
}

/** The lists a page waits for, one after the other, with the progress shown. first: nothing was kept before. */
async function loadNow(need: ListDef[], first: boolean, m: Me) {
  const total = need.length
  if (total) emit({ busy: true, done: 0, total, first })
  let done = 0
  for (const d of need) {
    await oneAtATime(() => fetchList(d, m))
    done++
    emit({ busy: done < total, done, total, first })
  }
}
/** Big lists: one at a time, behind the page. */
async function loadBehind(later: ListDef[], m: Me) {
  later.forEach(d => bgBusy.add(d.key))
  try {
    for (const d of later) {
      await oneAtATime(() => fetchList(d, m))
      bgBusy.delete(d.key)
    }
  } catch {
    later.forEach(d => bgBusy.delete(d.key))
  }
}

async function readVersions(): Promise<boolean> {
  try {
    if (typeof document !== 'undefined') lang = document.documentElement.lang || 'en'
    const m: Me | null = await call('fn_cache_versions')
    if (!m) {
      await clearCache()
      return false
    }
    await keepFor(m)
    me = m
    dirty = false
    const defs = lists(m)
    const need = await outdated(defs, m)
    const now = need.filter(d => !d.bg)
    await loadNow(now, now.length === defs.filter(d => !d.bg).length, m)
    void loadBehind(
      need.filter(d => d.bg && !bgBusy.has(d.key)),
      m,
    )
    checkedAt = Date.now()
    return true
  } catch {
    return false
  } finally {
    syncing = null
  }
}

/** Ask the database who we are and what changed; fetch what is missing or old. true = cache usable. */
export function sync(force = false): Promise<boolean> {
  if (syncing) return syncing
  if (!force && !dirty && me && Date.now() - checkedAt < RECHECK_MS) return Promise.resolve(true)
  syncing = readVersions()
  return syncing
}

/* ---------- local answers ---------- */
const coll = typeof Intl !== 'undefined' ? new Intl.Collator('en') : null
const cmp = (a: string, b: string) => (coll ? coll.compare(a ?? '', b ?? '') : a < b ? -1 : a > b ? 1 : 0)
const lc = (s: unknown) => (s == null ? '' : String(s)).toLowerCase()

// jsonb::text as Postgres prints it (keys by length then bytes, ", " and ": "), for the r.data::text ilike test
function pgText(v: unknown): string {
  if (v === null || v === undefined) return 'null'
  if (Array.isArray(v)) return '[' + v.map(pgText).join(', ') + ']'
  if (typeof v === 'object') {
    const ks = Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0))
    return '{' + ks.map(k => JSON.stringify(k) + ': ' + pgText((v as Record<string, unknown>)[k])).join(', ') + '}'
  }
  return JSON.stringify(v)
}
const field = (d: Json, k: string) => (d && typeof d === 'object' && !Array.isArray(d) ? d[k] : undefined)
const txt = (v: unknown) => (v === null || v === undefined ? null : typeof v === 'object' ? pgText(v) : String(v))

/** How many rows are asked for: at least one, at most what the database gives. */
const limitOf = (a: Args, usual: number, most: number) =>
  Math.min(Math.max(Number(a?.p_limit ?? usual) || usual, 1), most)

/** The order of public.mdx_lookup: the code itself, codes that start with it, names that start with it or contain it. */
const rankOf = (code: string, name: string, q: string) =>
  +(code === q) * 8 + +code.startsWith(q) * 4 + +name.startsWith(q) * 2 + +name.includes(q)

function mdxLookup(code: string, a: Args) {
  const data = mem.get('mdx:' + code)?.data as MdxData | undefined
  if (!data) return undefined
  const keyCol = data.key_col
  const rows = data.rows || []
  const q = str(a?.p_q).trim()
  const key = a?.p_key
  const lim = limitOf(a, 30, 100)
  const ql = q.toLowerCase()
  const isKey = ([rk, d]: MdxRow) => key == null || rk === key || (keyCol != null && txt(field(d, keyCol)) === key)
  const { p_filter_col: fc, p_filter_val: fv } = a || {}
  const fits = ([, d]: MdxRow) => !fc || !fv || txt(field(d, String(fc))) === fv
  // everything contains the empty text
  const says = ([rk, d]: MdxRow) => lc(rk).includes(ql) || lc(pgText(d)).includes(ql)
  // a retired code is found by its key, not offered; an organization's own partners keep their own rule
  const offered = ([, d]: MdxRow) => key != null || code === 'PRT' || txt(field(d, 'ACTIVE')) !== 'N'
  let out = rows.filter(r => isKey(r) && fits(r) && offered(r) && says(r))
  if (q) {
    out = out
      .map(r => ({ r, s: rankOf(lc(r[0]), lc(txt(field(r[1], code + '_NAME'))), ql) }))
      .sort((x, y) => y.s - x.s || cmp(x.r[0], y.r[0]))
      .map(x => x.r)
  }
  return out.slice(0, lim).map(([row_key, data]) => ({ row_key, data }))
}

const norm = (s: string) => s.replace(/\*/g, 'X').replace(/ /g, '-').trim().toUpperCase()
// items row: [code, desc, desc_ar, uom, hs, type, status, barcode, names, kind, is_manufacturable, has_recipe]
function itemSearch(a: Args, max: number, shape: 'order' | 'bom') {
  const rows = (mem.get('items:' + lang)?.data as { rows?: ItemRow[] } | undefined)?.rows
  if (!rows) return undefined
  const q = str(a?.p_q).trim()
  if (!q) return []
  const n = norm(q),
    ql = q.toLowerCase()
  const lim = Math.min(Math.max(Number(a?.p_limit ?? (shape === 'order' ? 8 : 12)) || 8, 1), 30)
  const hit = rows.filter(
    r => r[0].startsWith(n) || lc(r[0]).includes(ql) || lc(r[1]).includes(ql) || lc(r[2]).includes(ql) || r[7] === q,
  )
  hit.sort(
    (x, y) =>
      +(y[0] === n) - +(x[0] === n) ||
      +y[0].startsWith(n) - +x[0].startsWith(n) ||
      +(y[6] === 'ACTIVE') - +(x[6] === 'ACTIVE') ||
      cmp(x[0], y[0]),
  )
  return hit.slice(0, lim).map(r =>
    shape === 'order'
      ? {
          item_code: r[0],
          description: r[1],
          description_ar: r[2],
          base_uom: r[3],
          hs_code: r[4],
          type_code: r[5],
          status: r[6],
          exact: r[0] === n,
        }
      : {
          item_code: r[0],
          description: r[1],
          names: r[8],
          base_uom: r[3],
          type_code: r[5],
          kind: r[9],
          status: r[6],
          is_manufacturable: r[10],
          has_recipe: r[11],
        },
  )
}

// ports row: [code, name, country, country_name, seaport, airport, dryport, airports of the city?] (same answer as public.fn_unlocode_search)
function portSearch(a: Args) {
  const ports = mem.get('ports')?.data
  if (!Array.isArray(ports)) return undefined
  const t = str(a?.p_q).trim()
  if (t.length < 2) return []
  const u = t.toUpperCase(),
    tl = t.toLowerCase()
  const lim = limitOf(a, 20, 50)
  const hit = (ports as PortRow[]).filter(
    r =>
      String(r[0]).startsWith(u) ||
      lc(r[1]).includes(tl) ||
      lc(r[3]).startsWith(tl) ||
      (!!r[7] && lc(r[7]).includes(tl)),
  )
  hit.sort(
    (x, y) =>
      +(y[0] === u) - +(x[0] === u) ||
      +lc(y[1]).startsWith(tl) - +lc(x[1]).startsWith(tl) ||
      +(y[4] || y[5]) - +(x[4] || x[5]) ||
      cmp(x[1], y[1]),
  )
  return hit.slice(0, lim).map(r => ({
    code: r[0],
    name: r[1],
    country: r[2],
    country_name: r[3],
    seaport: !!r[4],
    airport: !!r[5],
    dryport: !!r[6],
  }))
}
// HS row: [code, description] (same answer as public.fn_hs_search)
function hsSearch(a: Args) {
  const hs = mem.get('hs')?.data
  if (!Array.isArray(hs)) return undefined
  const q = a?.p_q
  if (q == null) return []
  const ql = String(q).toLowerCase()
  const d = String(q).replace(/[^0-9]/g, '')
  const hit = (hs as HsRow[])
    .filter(r => (d !== '' && String(r[0]).startsWith(d)) || lc(r[1]).includes(ql))
    .slice(0, 30)
    .map(r => ({ code: r[0], description: r[1] }))
  // the kept list has only the English texts: words in another language are looked up in the database
  return hit.length || d !== '' ? hit : undefined
}

const ownItems = (a: Args) =>
  !!me?.item_company && (a?.p_tenant == null || (a.p_tenant === me.tenant && me.tenant_org === me.item_company))
const emptyArgs = (a: Args) => !a || Object.keys(a).every(k => a[k] == null)

const kept = (key: string) => mem.get(key)?.data
/** The database functions that are answered here, when the list they need is kept. */
const LOCAL: Record<string, (a: Args, who: Me) => unknown> = {
  mdx_lookup: a => {
    if (a?.p_once) return undefined // each value once: only the database can say which row stands for it
    const c = str(a?.p_code).toUpperCase()
    return MDX.includes(c) || c === 'PRT' ? mdxLookup(c, a) : undefined
  },
  fn_master_uoms: a => (emptyArgs(a) ? kept('master:uoms') : undefined),
  fn_master_incoterms: a => (emptyArgs(a) ? kept('master:incoterms') : undefined),
  fn_partner_list_v2: (a, who) =>
    emptyArgs(a) || (!who.all && a?.p_company === who.tenant) ? kept('partners') : undefined,
  fn_order_item_search: a => (ownItems(a) ? itemSearch(a, 30, 'order') : undefined),
  fn_bom_item_search: a => (ownItems(a) ? itemSearch(a, 30, 'bom') : undefined),
  fn_unlocode_search: portSearch,
  fn_hs_search: hsSearch,
}
const answer = (fn: string, a: Args) => (me ? LOCAL[fn](a, me) : undefined)

/* ---------- shared identity answers (20 Dec 2026, owner "go for 1") ----------
 * Many parts of one page ask the database the same "who am I" questions at the same moment
 * (act-as state, internal act-as, session policy, upgrade status). One answer is now shared by all of
 * them for 30 seconds in this tab. Any change (act-as start/stop, saves, sign-in/out) forgets it at once.
 */
const SHARE = new Set([
  'fn_act_as_current',
  'fn_act_as_internal_me',
  'fn_session_policy',
  'fn_upgrade_status',
  'fn_my_profile',
])
// page settings kept in the browser (20 Dec)
const SET_RPC = new Set(['fn_modules_get', 'fn_features_get', 'fn_nav_menu_get'])
const SET_TABLE_RE = /\/rest\/v1\/(ui_table_layouts|ui_table_layout_defaults)(\?|$)/
const SHARE_MS = 30_000
const shared = new Map<string, { t: number; p: Promise<RpcAnswer> }>()

/* ---------- the wrapper around supabase.rpc ---------- */
class Local<T> implements PromiseLike<T> {
  constructor(private p: Promise<T>) {}
  then<A = T, B = never>(ok?: ((v: T) => A | PromiseLike<A>) | null, no?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return this.p.then(ok, no)
  }
  catch<B = never>(no?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return this.p.catch(no)
  }
  finally(f?: (() => void) | null) {
    return this.p.finally(f)
  }
  abortSignal() {
    return this
  }
  throwOnError() {
    return this
  }
  returns() {
    return this
  }
  overrideTypes() {
    return this
  }
}

/** Something was written: what is kept may be old now. */
function forget() {
  dirty = true
  changes++
  shared.clear()
  setBusy.clear()
  clearing = clearSettings().catch(() => {})
}
/** Forgets again when the change is done: what was read while it was on its way may still be the old state. */
function forgetAfter<T extends PromiseLike<RpcAnswer>>(sent: T): T {
  const done = sent.then.bind(sent)
  const then: PromiseLike<RpcAnswer>['then'] = (ok, no) => done(r => (forget(), r)).then(ok, no)
  return Object.assign(sent, { then })
}

type Ask = () => PromiseLike<RpcAnswer>
const given = (data: unknown, how = 'cache'): RpcAnswer => ({
  data,
  error: null,
  count: null,
  status: 200,
  statusText: `OK (${how})`,
})

/** A signed-out tab has nothing to keep alive: the database is not called (it would only answer "permission denied") and the
 *  page is told, so that it goes to the sign-in page. No answer about the session (no connection) is not "signed out". */
async function touchSession(c: Patchable, ask: Ask): Promise<RpcAnswer> {
  try {
    const s = await c.auth?.getSession?.()
    if (s?.data && !s.data.session && !s.error) return given({ ok: false, reason: 'signed_out' }, 'signed out')
  } catch {}
  return await ask()
}

/** The same question asked by several parts of a page goes out once. */
function askTogether(fn: string, ask: Ask): Promise<RpcAnswer> {
  const h = shared.get(fn)
  if (h && Date.now() - h.t < SHARE_MS) return h.p
  const p: Promise<RpcAnswer> = Promise.resolve(ask()).then(
    r => {
      if (!r || r.error) shared.delete(fn)
      return r
    },
    e => {
      shared.delete(fn)
      throw e
    },
  )
  shared.set(fn, { t: Date.now(), p })
  return p
}

async function keptSetting(fn: string, ask: Ask): Promise<RpcAnswer> {
  try {
    const { data } = await setGet('set:rpc:' + fn, async () => {
      const r = await ask()
      return { ok: !!r && !r.error, data: r }
    })
    const isAnswer = data && typeof data === 'object' && 'error' in data && 'data' in data
    return isAnswer ? (data as RpcAnswer) : given(data)
  } catch {}
  return await ask()
}

/** From the lists kept in the browser, when they are up to date within 4 seconds; else from the database. */
async function answerHere(fn: string, args: Args, ask: Ask): Promise<RpcAnswer> {
  try {
    const ok = await Promise.race([sync(), new Promise<boolean>(r => setTimeout(() => r(false), 4000))])
    const d = ok ? answer(fn, args) : undefined
    if (d !== undefined) return given(d)
  } catch {}
  return await ask()
}

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
type KeptPage = { status: number; cr: string | null; ct: string | null; body: string }
const urlOf = (input: RequestInfo | URL) =>
  typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
const methodOf = (input: RequestInfo | URL, init?: RequestInit) =>
  String(init?.method || (input instanceof Request && input.method) || 'GET').toUpperCase()
const pageOf = (d: KeptPage) =>
  new Response(d.body, {
    status: d.status,
    headers: { 'content-type': d.ct || 'application/json', ...(d.cr && { 'content-range': d.cr }) },
  })
async function toKeep(r: Response) {
  const [cr, ct] = [r.headers.get('content-range'), r.headers.get('content-type')]
  const data: KeptPage = { status: r.status, cr, ct, body: await r.text() }
  return { ok: r.status === 200 || r.status === 206, data }
}
/** Table layouts are read with .from(): GET answers are kept, and forgotten on any change to those tables. */
function layoutFetch(of: Fetch): Fetch {
  return async (input, init) => {
    const url = urlOf(input)
    if (!SET_TABLE_RE.test(url)) return of(input, init)
    if (methodOf(input, init) !== 'GET') {
      forget()
      return of(input, init).finally(forget)
    }
    const accept = new Headers(init?.headers || undefined).get('Accept') || ''
    try {
      const key = 'set:get:' + accept + '|' + url.replace(/^https?:\/\/[^/]+/, '')
      const { data } = await setGet(key, () => of(input, init).then(toKeep))
      return pageOf(data as KeptPage)
    } catch {
      return of(input, init)
    }
  }
}

export function wrapClient<C extends object>(client: C): C {
  const c = client as Patchable
  if (typeof window === 'undefined' || !client || c.__bykCache) return client
  const orig: RawRpc = c.rpc.bind(client)
  rawRpc = orig
  clientRef = c
  c.__bykCache = true
  const rest = c.rest
  if (typeof rest?.fetch === 'function') rest.fetch = layoutFetch(rest.fetch)
  try {
    c.auth?.onAuthStateChange?.((ev: string) => {
      if (ev !== 'TOKEN_REFRESHED' && ev !== 'INITIAL_SESSION') shared.clear()
    })
  } catch {}
  c.rpc = (fn: string, args?: Args, opts?: unknown) => {
    const plain = !opts && emptyArgs(args)
    if (fn === 'fn_session_touch') return new Local(touchSession(c, () => orig(fn, args, opts)))
    if (SHARE.has(fn) && plain) return new Local(askTogether(fn, () => orig(fn, args)))
    if (SET_RPC.has(fn) && plain) return new Local(keptSetting(fn, () => orig(fn, args)))
    if (Object.hasOwn(LOCAL, fn) && !opts) return new Local(answerHere(fn, args, () => orig(fn, args)))
    if (!changesData(fn)) return orig(fn, args, opts)
    forget()
    return forgetAfter(orig(fn, args, opts))
  }
  return client
}
