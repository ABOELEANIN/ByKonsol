import type { Db } from '@/infra/supabase/types'
import type { Database } from '@/infra/supabase/database.types'

/* My MAP data kept in the browser. It stands apart from the pictures (mapcache.ts), because signing out needs it at once.
 * The answers of the map's own database calls (shipments, country ports, pin details) are kept in IndexedDB per
 * signed-in user. My MAP shows the kept copy at once, then asks the database as before and replaces it.
 * Signing out empties it. */
const DDB = 'byk-map',
  DST = 'kv'
function ddb(): Promise<IDBDatabase | null> {
  return new Promise(res => {
    try {
      const r = indexedDB.open(DDB, 1)
      r.onupgradeneeded = () => r.result.createObjectStore(DST)
      r.onsuccess = () => res(r.result)
      r.onerror = () => res(null)
    } catch {
      res(null)
    }
  })
}
async function ddo<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest | void): Promise<T | undefined> {
  const db = await ddb()
  if (!db) return undefined
  return new Promise(res => {
    try {
      const tx = db.transaction(DST, mode)
      const rq = f(tx.objectStore(DST))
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
export async function clearMapData() {
  if (typeof indexedDB !== 'undefined')
    await ddo('readwrite', s => {
      s.clear()
    })
}

type RpcRes<T> = { data: T | null; error: { message: string } | null }
/** the two parts of the Supabase client mapRpc uses */
type RpcClient = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>
  auth: { getSession: () => Promise<{ data: { session: { user?: { id?: string } } | null } }> }
}
async function uidOf(sb: RpcClient): Promise<string> {
  try {
    const { data } = await sb.auth.getSession()
    return data?.session?.user?.id || ''
  } catch {
    return ''
  }
}
/** sb.rpc(fn, args) with a kept copy: early(copy) runs first when the browser has one; the database answer is kept */
export async function mapRpc<T = unknown>(
  db: Db,
  fn: keyof Database['public']['Functions'],
  args: Record<string, unknown>,
  early?: (data: T) => void,
): Promise<RpcRes<T>> {
  const sb = db as RpcClient
  const uid = typeof indexedDB === 'undefined' ? '' : await uidOf(sb)
  const lang = typeof document === 'undefined' ? 'en' : document.documentElement.lang || 'en'
  const key = uid && [uid, lang, fn, JSON.stringify(args)].join('|')
  let fresh = false
  const net = Promise.resolve(sb.rpc(fn, args)).then(r => {
    fresh = !r.error // a refusal that comes before the kept copy is read does not replace it
    return r as RpcRes<T>
  })
  if (key && early)
    ddo<{ uid: string; data: T }>('readonly', s => s.get(key)).then(v => {
      if (fresh || v?.uid !== uid) return
      try {
        early(v.data)
      } catch {}
    })
  const r = await net
  if (key && !r.error && r.data != null)
    ddo('readwrite', s => {
      s.put({ uid, at: Date.now(), data: r.data }, key)
    })
  return r
}
