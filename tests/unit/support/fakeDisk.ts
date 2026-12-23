/** The few parts of IndexedDB that the caches use, kept in maps: database name -> key -> value. */
export const disk = new Map<string, Map<string, unknown>>()

export function fakeIndexedDb() {
  const later = (f: () => void) => setTimeout(f, 0)
  return {
    open: (name: string) => {
      const rows = disk.get(name) ?? new Map<string, unknown>()
      disk.set(name, rows)
      const store = {
        get: (k: string) => ({ result: rows.get(k) }),
        put: (v: unknown, k: string) => void rows.set(k, v),
        delete: (k: string) => void rows.delete(k),
        clear: () => rows.clear(),
        getAllKeys: () => ({ result: [...rows.keys()] }),
      }
      const db = {
        close: () => {},
        transaction: () => {
          const tx = { objectStore: () => store, oncomplete: () => {} }
          later(() => tx.oncomplete())
          return tx
        },
      }
      const request = { result: db, onsuccess: () => {} }
      later(() => request.onsuccess())
      return request
    },
  }
}
