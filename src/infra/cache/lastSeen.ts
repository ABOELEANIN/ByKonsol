'use client'
/* Last-seen lists (21 Dec 2026, owner "utilize the maximum browser memory"): a page shows the list it showed
 * last time at once, then reloads it from the database. Kept in IndexedDB per signed-in person; emptied on sign-out. */

const DB = 'byk-last'
const STORE = 'k'
let dbp: Promise<IDBDatabase | null> | null = null

function open(): Promise<IDBDatabase | null> {
  if (dbp) return dbp
  dbp = new Promise(res => {
    try {
      if (typeof indexedDB === 'undefined') return res(null)
      const r = indexedDB.open(DB, 1)
      r.onupgradeneeded = () => r.result.createObjectStore(STORE)
      r.onsuccess = () => res(r.result)
      r.onerror = () => res(null)
    } catch {
      res(null)
    }
  })
  return dbp
}
async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest | void): Promise<T | undefined> {
  const db = await open()
  if (!db) return undefined
  return new Promise(res => {
    try {
      const tx = db.transaction(STORE, mode)
      const rq = f(tx.objectStore(STORE))
      tx.oncomplete = () => res(rq ? (rq.result as T) : undefined)
      tx.onerror = tx.onabort = () => res(undefined)
    } catch {
      res(undefined)
    }
  })
}
/** any client with Supabase's auth.getSession() */
type AuthClient = {
  auth?: { getSession?: () => Promise<{ data?: { session?: { user?: { id?: string } } | null } } | null> }
} | null

async function uidOf(supabase: AuthClient): Promise<string | null> {
  try {
    const r = await supabase?.auth?.getSession?.()
    return r?.data?.session?.user?.id || null
  } catch {
    return null
  }
}

/** The list this person last saw under this key, or undefined. */
export async function lastGet<T>(supabase: AuthClient, key: string): Promise<T | undefined> {
  const uid = await uidOf(supabase)
  if (!uid) return undefined
  const e = await run<{ uid: string; data: T }>('readonly', s => s.get(key))
  return e && e.uid === uid ? e.data : undefined
}

/** Remember the list for next time (not awaited by callers). */
export async function lastPut(supabase: AuthClient, key: string, data: unknown) {
  const uid = await uidOf(supabase)
  if (!uid) return
  await run('readwrite', s => {
    s.put({ uid, data, t: Date.now() }, key)
  })
}

/** Sign-out: forget every last-seen list. */
export async function lastClear() {
  await run('readwrite', s => {
    s.clear()
  })
}
