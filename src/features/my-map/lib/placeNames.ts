// Names of ports, border posts, airports and cities in the language of the app.
// They are not in the app's dictionaries (tens of thousands): public.fn_map_place_names gives those of one country.
import type { Db } from '@/infra/supabase/types'
import { mapRpc } from '@/infra/cache/mapAnswers'
import { useSyncExternalStore } from 'react'

type Names = Record<string, string>
const store = new Map<string, Names>()
const listeners = new Set<() => void>()
let version = 0
const lang = () => (typeof document === 'undefined' ? 'en' : document.documentElement.lang || 'en')

/** the name of a place in the language of the app, or the English one while there is no translation */
export const placeName = (cc: string | undefined, en: string) => store.get(lang() + '|' + cc)?.[en] || en

/** remembers names of a country and tells the map and the open card */
export function addPlaceNames(language: string, cc: string, names: Names) {
  const key = language + '|' + cc
  store.set(key, { ...store.get(key), ...names })
  version++
  listeners.forEach(f => f())
}

/** for a component that shows place names: it is drawn again when names arrive */
export function usePlaceNames() {
  useSyncExternalStore(
    f => {
      listeners.add(f)
      return () => void listeners.delete(f)
    },
    () => version,
    () => 0,
  )
  return placeName
}

/** loads the names of a country and of its neighbours' border posts, now and after each change of language */
export function watchPlaceNames(db: Db, cc: string, neighbours: string[], changed: () => void) {
  const load = () => {
    changed()
    const language = lang()
    if (language === 'en') return
    const ask = (country: string, border: boolean) => {
      const put = (names: Names | null) => {
        if (names) addPlaceNames(language, country, names)
      }
      mapRpc<Names>(db, 'fn_map_place_names', { p_lang: language, p_cc: country, p_border: border }, put)
        .then(r => put(r.error ? null : r.data))
        .catch(() => undefined)
    }
    ask(cc, false)
    new Set(neighbours).forEach(n => {
      if (n !== cc) ask(n, true)
    })
  }
  listeners.add(changed)
  load()
  const mo = new MutationObserver(load)
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] })
  return () => {
    listeners.delete(changed)
    mo.disconnect()
  }
}
