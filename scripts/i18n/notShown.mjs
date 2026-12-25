// Texts that no person reads on a screen, by reason: not-shown.json (source code), not-shown-database.json (database functions).
// "You are …" stands for every text that begins with "You are ".
import { readFileSync } from 'node:fs'

const fits = (entry, text) => (entry.endsWith(' …') ? text.startsWith(entry.slice(0, -1)) : entry === text)

export function notShown(name) {
  const list = Object.values(JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8')))
  const files = new Set(list.flatMap(x => x.files ?? []))
  const entries = list.flatMap(x => x.texts ?? [])
  const used = new Set()
  return {
    isNotShown({ text, at }) {
      if (at.every(place => files.has(place.replace(/:\d+$/, '')))) return true
      const hits = entries.filter(e => fits(e, text))
      hits.forEach(e => used.add(e))
      return hits.length > 0
    },
    /** Entries that no text needs any more */
    leftOver: () => entries.filter(e => !used.has(e)),
  }
}
