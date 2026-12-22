// What the browser remembers in localStorage about the work of one person or organization. Signing out removes it.
// A new key that can hold a name, a reference or a search text belongs here; look and layout choices do not.
export const SEARCH_RECENT_KEY = 'byk_search_recent'
export const FLOW_CLIP_KEY = 'byk-flow-clip'
export const PRIVATE_KEYS = [SEARCH_RECENT_KEY, FLOW_CLIP_KEY]

export function clearPrivateKeys() {
  try {
    for (const k of PRIVATE_KEYS) localStorage.removeItem(k)
  } catch {
    // storage is switched off: there is nothing to remove
  }
}
